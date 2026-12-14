/* =========================================================
   鬧彆扭偵探工作坊｜遊戲主程式
   每個案件：① 蒐證（男生說／女生說的證詞判讀）② 現場鑑識（量面積）③ 和好工作坊（自由設計，符合條件就過關）
   資料：stu.detective = { done: { 案件: { t, perfect } }, cur: { c, step, i, miss, shapes }, ans, cor }
   老師開放：stu.detectiveOpen = 開放到第幾案（0 = 不能玩）；還要先破前一案才能辦下一案
   ========================================================= */
let STU = null, DT = null, CASE = null, BUSY = false, QS = null;
const $ = id => document.getElementById(id);
const CELL = 40;   // 1 公尺畫成幾個像素
const STEP_NAMES = ["① 蒐證", "② 現場鑑識", "③ 和好工作坊"];
const CASE_BY_ID = {};
DET_CASES.forEach((c, k) => { c.k = k; CASE_BY_ID[c.id] = c; });

/* ---------------- 資料 ---------------- */
function normDt(s) {
  const d = Object.assign({ done: {}, cur: null, ans: 0, cor: 0, helpSeen: false }, s.detective || {});
  if (!d.done || typeof d.done !== "object" || Array.isArray(d.done)) d.done = {};
  if (d.cur && (typeof d.cur !== "object" || !CASE_BY_ID[d.cur.c])) d.cur = null;
  if (d.cur) {
    d.cur.step = Math.min(2, Math.max(0, Number(d.cur.step) || 0));
    d.cur.i = Math.max(0, Number(d.cur.i) || 0);
    d.cur.miss = Math.max(0, Number(d.cur.miss) || 0);
    if (!Array.isArray(d.cur.shapes)) d.cur.shapes = [];
  }
  d.ans = Number(d.ans) || 0; d.cor = Number(d.cor) || 0;
  s.detective = d;
  return d;
}
async function save(coinDelta = 0) {
  await saveGameFields(STU, ["detective"], coinDelta);
  $("dtCoins").textContent = STU.coins || 0;
}
let saveTimer = null;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => save().catch(() => {}), 2500); }
const openCount = () => Math.max(0, Math.min(DET_CASES.length, Number(STU.detectiveOpen) || 0));
const isDone = c => !!DT.done[c.id];
function lockReason(c) {
  if (c.k >= openCount()) return "老師還沒開放這個案件";
  if (c.k > 0 && !isDone(DET_CASES[c.k - 1])) return "先破解上一個案件，才能接這個案子";
  return "";
}

/* ---------------- 幾何 ---------------- */
const fmt = n => (Math.round(n * 100) / 100).toString();
function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}
function centroid(pts) {
  const n = pts.length;
  return [pts.reduce((a, p) => a + p[0], 0) / n, pts.reduce((a, p) => a + p[1], 0) / n];
}
function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const bbox = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
// 兩個圖形有沒有重疊（細格取樣；偏移量刻意不在格線上，邊貼邊不算重疊）
function overlaps(a, b) {
  const A = bbox(a), B = bbox(b);
  const x0 = Math.max(A[0], B[0]), y0 = Math.max(A[1], B[1]), x1 = Math.min(A[2], B[2]), y1 = Math.min(A[3], B[3]);
  if (x1 - x0 < 0.05 || y1 - y0 < 0.05) return false;
  for (let x = Math.floor(x0 * 4) / 4 + 0.0831; x < x1; x += 0.25)
    for (let y = Math.floor(y0 * 4) / 4 + 0.1457; y < y1; y += 0.25)
      if (inPoly(x, y, a) && inPoly(x, y, b)) return true;
  return false;
}
function regionArea(map, r) {
  let a = polyArea(r.shape.pts);
  [].concat(r.minus || []).forEach(id => { const h = map.regions.find(x => x.id === id); if (h) a -= polyArea(h.shape.pts); });
  return a;
}

/* ---------------- 工作坊的圖形 ---------------- */
function fixParams(sh) {
  const p = sh.p, def = DET_SHAPES[sh.s].params;
  def.forEach(([k, , lo, hi]) => { p[k] = Math.max(lo, Math.min(hi, Math.round(Number(p[k]) || lo))); });
  if (sh.s === "tri") p.apex = Math.min(p.apex, p.b);
  if (sh.s === "trap") p.top = Math.min(p.top, p.bottom - 1);
}
function shapeArea(sh) {
  const p = sh.p;
  if (sh.s === "rect") return p.w * p.h;
  if (sh.s === "para") return p.b * p.h;
  if (sh.s === "tri") return p.b * p.h / 2;
  return (p.top + p.bottom) * p.h / 2;
}
function shapeBase(sh) {
  const p = sh.p;
  if (sh.s === "rect") return D_R(0, 0, p.w, p.h);
  if (sh.s === "para") return D_P(0, 0, p.b, p.h, p.off);
  if (sh.s === "tri") return D_T(0, 0, p.b, p.h, p.apex);
  return D_Z(0, 0, p.bottom, p.top, p.h, Math.floor((p.bottom - p.top) / 2));
}
function shapeLocal(sh) {
  let pts = shapeBase(sh).pts.map(p => p.slice());
  for (let r = 0; r < (sh.rot || 0); r++) pts = pts.map(([x, y]) => [-y, x]);
  const mx = Math.min(...pts.map(p => p[0])), my = Math.min(...pts.map(p => p[1]));
  return pts.map(([x, y]) => [x - mx, y - my]);
}
const shapePts = sh => shapeLocal(sh).map(([x, y]) => [x + sh.x, y + sh.y]);
function shapeSize(sh) { const b = bbox(shapeLocal(sh)); return [b[2], b[3]]; }
function areaHint(s) {
  return { rect: "長方形面積＝長×寬", para: "平行四邊形面積＝底×高", tri: "三角形面積＝底×高÷2", trap: "梯形面積＝（上底＋下底）×高÷2" }[s];
}
function paramText(sh) {
  return DET_SHAPES[sh.s].params.filter(([k]) => k !== "off" && k !== "apex").map(([k, label]) => `${label} ${sh.p[k]}`).join("、");
}

/* ---------------- 開始 ---------------- */
window.onPageReady = async () => {
  STU = await loadSessionStudentOrRedirect();
  if (!STU) return;
  $("viewLoading").classList.add("hidden");
  $("dtCoins").textContent = STU.coins || 0;
  if (openCount() <= 0) { $("viewLocked").classList.remove("hidden"); return; }
  DT = normDt(STU);
  $("dtStuId").textContent = STU.id;
  $("dtStuName").textContent = STU.name || "";
  showHome();
  if (!DT.helpSeen) openHelp(true);
};

function showHome() {
  CASE = null; QS = null;
  $("viewCase").classList.add("hidden");
  $("viewHome").classList.remove("hidden");
  $("dtTotal").textContent = DET_CASES.length;
  $("dtSolved").textContent = DET_CASES.filter(isDone).length;
  $("caseGrid").innerHTML = DET_CASES.map(c => {
    const why = lockReason(c), done = DT.done[c.id], going = DT.cur && DT.cur.c === c.id;
    const stamp = done ? `<span class="dt-stamp ${done.perfect ? "is-perfect" : ""}">${done.perfect ? "完美破案" : "已破案"}</span>` : "";
    const sub = why ? `🔒 ${why}` : going ? `🔎 辦案中：${STEP_NAMES[DT.cur.step]}` : done ? "可以再挑戰一次（不會再給金幣）" : "新案件！";
    return `<button class="dt-case" ${why ? "disabled" : ""} onclick="startCase('${c.id}')">
      ${stamp}
      <div class="flex items-center gap-3">
        <span class="text-4xl">${c.icon}</span>
        <div class="min-w-0">
          <p class="text-xs font-black text-[#6B5A35]">案件 ${c.k + 1}・${escapeHtml(c.place)}</p>
          <p class="k-display text-xl leading-tight">${escapeHtml(c.title)}</p>
          <p class="text-sm font-bold text-[#5B6B78] mt-1">數學：${escapeHtml(c.math)}</p>
        </div>
      </div>
      <p class="text-sm font-bold mt-2 ${why ? "text-[#8A6D3B]" : going ? "text-[#2E7D5B]" : "text-[#41525E]"}">${sub}</p>
    </button>`;
  }).join("");
  window.scrollTo(0, 0);
}

async function startCase(id) {
  const c = CASE_BY_ID[id];
  if (!c || lockReason(c) || BUSY) return;
  if (!DT.cur || DT.cur.c !== id) {
    if (DT.cur && DT.cur.c !== id && !confirm("你還有一個案件辦到一半，換案件的話那個案件要重新開始。確定嗎？")) return;
    DT.cur = { c: id, step: 0, i: 0, miss: 0, shapes: [] };
    try { await save(); } catch (e) { reportError("存檔", e); }
  }
  CASE = c;
  $("viewHome").classList.add("hidden");
  $("viewCase").classList.remove("hidden");
  $("csPlace").textContent = `案件 ${c.k + 1}・${c.place}・數學：${c.math}`;
  $("csTitle").textContent = `${c.icon} ${c.title}`;
  renderStep();
}
async function leaveCase() {
  clearTimeout(saveTimer);
  try { await save(); } catch (e) { /* 下次再存 */ }
  showHome();
}
function renderSteps() {
  const st = DT.cur.step;
  $("csSteps").innerHTML = STEP_NAMES.map((n, k) => `<span class="${k < st ? "is-done" : k === st ? "is-now" : ""}">${k < st ? "✓ " : ""}${n}</span>`).join("");
}
function renderStep() {
  renderSteps();
  $("csNext").classList.add("hidden");
  window.scrollTo(0, 0);
  const st = DT.cur.step;
  // 上次剛好答完最後一題就離開：直接進到下一步
  if (st === 0 && DT.cur.i >= CASE.clues.length) { goStep(1); return; }
  if (st === 1 && DT.cur.i > CASE.evid.length) { goStep(2); return; }
  if (st === 0) renderClues();
  else if (st === 1) renderEvid();
  else renderBuild();
}
async function goStep(n) {
  DT.cur.step = n; DT.cur.i = 0;
  try { await save(); } catch (e) { reportError("存檔", e); }
  renderStep();
}

/* ---------------- 選擇題、數字題（共用） ---------------- */
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function choiceHtml(q) {
  const opts = shuffle(q.o.map((t, k) => ({ t, ok: k === 0 })));
  return `<p class="k-qtext">${escapeHtml(q.q)}</p>
    <div class="grid gap-3 mt-3" id="qOpts">${opts.map((o, k) => `<button class="k-opt" data-ok="${o.ok ? 1 : 0}" onclick="pickOpt(this)"><span class="k-opt-key">${"ABCD"[k]}</span><span class="k-opt-txt">${escapeHtml(o.t)}</span></button>`).join("")}</div>
    <div id="qFb" class="hidden mt-4"></div>`;
}
function numHtml(q, unit) {
  return `<p class="k-qtext">${escapeHtml(q.q)}</p>
    <div class="flex flex-wrap items-center gap-2 mt-3">
      <input id="qNum" type="text" inputmode="decimal" autocomplete="off" class="k-input w-36 text-center text-2xl py-2" placeholder="?" onkeydown="if(event.key==='Enter') submitNum()" />
      <span class="font-black text-lg">${unit}</span>
      <button id="qNumBtn" onclick="submitNum()" class="k-btn k-btn--yellow px-5 py-2">確定</button>
    </div>
    <div id="qFb" class="hidden mt-4"></div>`;
}
const toNum = s => Number(String(s).replace(/[０-９．]/g, ch => ch === "．" ? "." : String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/[^\d.]/g, ""));
function showFb(ok, html) {
  const fb = $("qFb");
  fb.className = `dt-fb ${ok ? "ok" : "no"} mt-4`;
  fb.innerHTML = html;
}
// 答對、答錯都記錄；答錯可以再試（但這一案就不是完美破案）
async function markAnswer(ok) {
  DT.ans += 1;
  if (ok) DT.cor += 1; else DT.cur.miss += 1;
  saveSoon();
}
function pickOpt(btn) {
  if (!QS || QS.done) return;
  const ok = btn.dataset.ok === "1";
  markAnswer(ok);
  if (ok) {
    QS.done = true;
    document.querySelectorAll("#qOpts .k-opt").forEach(b => { b.disabled = true; if (b.dataset.ok === "1") b.classList.add("is-right"); });
    showFb(true, `✅ 答對了！${QS.q.why ? escapeHtml(QS.q.why) : ""}`);
    QS.onRight();
  } else {
    btn.disabled = true; btn.classList.add("is-wrong");
    showFb(false, `🤔 再想一想！${QS.hint ? escapeHtml(QS.hint) : "回頭再仔細看一次證詞。"}`);
  }
}
function submitNum() {
  if (!QS || QS.done) return;
  const raw = $("qNum").value.trim();
  if (!raw) { $("qNum").focus(); return; }
  const v = toNum(raw);
  const ok = Math.abs(v - QS.ans) < 0.001;
  markAnswer(ok);
  if (ok) {
    QS.done = true;
    $("qNum").disabled = true; $("qNumBtn").disabled = true;
    showFb(true, `✅ 正確！面積是 ${fmt(QS.ans)} 平方公尺。`);
    QS.onRight();
  } else {
    showFb(false, `🤔 不太對喔，再算一次。提示：${escapeHtml(QS.hint || "")}`);
    $("qNum").select();
  }
}
function nextBtn(text, fn) {
  const b = $("csNext");
  b.textContent = text; b.onclick = fn; b.classList.remove("hidden");
}

/* ---------------- ① 蒐證 ---------------- */
function testimonyHtml(c) {
  return `<div class="grid md:grid-cols-2 gap-3">
    <div><p class="dt-who boy mb-1">👦 ${escapeHtml(c.boy.name)}（男生）說：</p><div class="dt-say boy">「${escapeHtml(c.boy.say)}」</div></div>
    <div><p class="dt-who girl mb-1">👧 ${escapeHtml(c.girl.name)}（女生）說：</p><div class="dt-say girl">「${escapeHtml(c.girl.say)}」</div></div>
  </div>`;
}
function renderClues() {
  const c = CASE, i = DT.cur.i;
  const got = c.clues.slice(0, i);
  const q = c.clues[i];
  $("csBody").innerHTML = `${testimonyHtml(c)}
    <div class="grid md:grid-cols-[1fr_15rem] gap-4 mt-5">
      <div class="dt-paper p-4">
        <p class="text-sm font-black text-[#6B5A35] mb-1">線索 ${i + 1} / ${c.clues.length}</p>
        ${choiceHtml(q)}
      </div>
      <div class="dt-note">
        <p class="k-display text-lg">📒 偵探筆記</p>
        <ul class="mt-1 space-y-1 list-disc pl-5" id="noteList">${got.map(g => `<li>${escapeHtml(g.why)}</li>`).join("") || `<li class="list-none -ml-5 text-[#8A7A55]">還沒有找到線索。</li>`}</ul>
      </div>
    </div>`;
  QS = { q, done: false, onRight: () => {
    DT.cur.i = i + 1;
    if (DT.cur.i >= c.clues.length) nextBtn("線索收集完成，前往現場鑑識 →", () => goStep(1));
    else nextBtn("下一條線索", async () => { try { await save(); } catch (e) {} renderClues(); });
  } };
}

/* ---------------- ② 現場鑑識 ---------------- */
function svgText(x, y, t, anchor = "middle", size = 15, extra = "") {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="middle" font-size="${size}" font-weight="900" fill="#1E2A33" stroke="#fff" stroke-width="4" paint-order="stroke" font-family="Noto Sans TC, sans-serif" ${extra}>${escapeHtml(t)}</text>`;
}
function labelSvg([x, y, t, side]) {
  const d = 0.32;
  const pos = { top: [x, y - d, "middle"], bottom: [x, y + d, "middle"], left: [x - 0.15, y, "end"], right: [x + 0.15, y, "start"] }[side] || [x, y, "middle"];
  return svgText(pos[0] * CELL, pos[1] * CELL, t, pos[2], 14);
}
function heightSvg(h) {
  if (!h) return "";
  const [x1, y1, x2, y2, t] = h;
  return `<line x1="${x1 * CELL}" y1="${y1 * CELL}" x2="${x2 * CELL}" y2="${y2 * CELL}" stroke="#1E2A33" stroke-width="2" stroke-dasharray="6 5"/>
    <rect x="${x2 * CELL}" y="${y2 * CELL - 9}" width="9" height="9" fill="none" stroke="#1E2A33" stroke-width="1.5"/>
    ${svgText(x1 * CELL + 6, (y1 + y2) / 2 * CELL, t, "start", 13)}`;
}
function mapSvg(map) {
  const W = map.w * CELL, H = map.h * CELL;
  const regs = map.regions.filter(r => !r.hole), holes = map.regions.filter(r => r.hole);
  const poly = (r, extra = "") => `<polygon points="${r.shape.pts.map(p => p.map(v => v * CELL).join(",")).join(" ")}" fill="${r.color}" stroke="#1E2A33" stroke-width="3" stroke-linejoin="round" ${extra}/>`;
  const tag = (r, k) => { const [cx, cy] = r.tag || centroid(r.shape.pts); return `<circle cx="${cx * CELL}" cy="${cy * CELL}" r="13" fill="#1E2A33"/><text x="${cx * CELL}" y="${cy * CELL + 1}" text-anchor="middle" dominant-baseline="middle" font-size="14" font-weight="900" fill="#fff">${"ABCDE"[k]}</text>`; };
  const M = CELL * 0.35;   // 四周留白，邊上的數字才不會被切掉
  return `<svg viewBox="${-M} ${-M} ${W + 2 * M} ${H + 2 * M}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(map.note)}">
    ${regs.map(r => poly(r)).join("")}
    ${holes.map(r => poly(r, 'fill-opacity="1" stroke-dasharray="7 4"')).join("")}
    ${map.regions.map(r => (r.shape.cut || []).map(([x1, y1, x2, y2]) => `<line x1="${x1 * CELL}" y1="${y1 * CELL}" x2="${x2 * CELL}" y2="${y2 * CELL}" stroke="#1E2A33" stroke-width="1.5" stroke-dasharray="3 4" opacity=".7"/>`).join("")).join("")}
    ${map.regions.map(r => heightSvg(r.shape.hgt)).join("")}
    ${map.regions.map(r => (r.shape.labels || []).map(labelSvg).join("")).join("")}
    ${regs.map((r, k) => tag(r, k)).join("")}
  </svg>`;
}
function mapLegend(map) {
  const holes = map.regions.filter(r => r.hole);
  return (holes.length ? `<span class="inline-flex items-center gap-1.5 mr-3 mb-1 font-bold text-sm"><span class="inline-block w-4 h-4 rounded border-2 border-dashed border-[#1E2A33] bg-[#B8C2CC]"></span>${[...new Set(holes.map(h => h.name))].map(escapeHtml).join("、")}（不能用）</span>` : "") + map.regions.filter(r => !r.hole).map((r, k) => `<span class="inline-flex items-center gap-1.5 mr-3 mb-1 font-bold text-sm"><span class="inline-flex w-6 h-6 rounded-full bg-[#1E2A33] text-white text-xs font-black items-center justify-center">${"ABCDE"[k]}</span><span class="inline-block w-4 h-4 rounded border-2 border-[#1E2A33]" style="background:${r.color}"></span>${escapeHtml(r.name)}</span>`).join("");
}
function renderEvid() {
  const c = CASE, i = DT.cur.i, all = [...c.evid, Object.assign({ t: "choice", verdict: true }, c.verdict)];
  const q = all[i];
  $("csBody").innerHTML = `<div class="grid md:grid-cols-[1.25fr_1fr] gap-4">
      <div>
        <p class="text-sm font-black text-[#6B5A35] mb-1">🗺️ ${escapeHtml(c.map.note)}</p>
        <div class="dt-map">${mapSvg(c.map)}</div>
        <div class="mt-2">${mapLegend(c.map)}</div>
        <p class="text-xs font-bold text-[#5B6B78] mt-1">虛線是高，數字的單位是公尺。圖沒有照比例畫，請用數字來算。</p>
      </div>
      <div class="dt-paper p-4">
        <p class="text-sm font-black text-[#6B5A35] mb-1">${q.verdict ? "🧠 最後推理" : `🔍 鑑識 ${i + 1} / ${c.evid.length}`}</p>
        ${q.t === "area" ? numHtml(q, "平方公尺") : choiceHtml(q)}
      </div>
    </div>
    <details class="mt-4 dt-note"><summary class="font-black cursor-pointer">再看一次證詞</summary><div class="mt-2">${testimonyHtml(c)}</div></details>`;
  if (q.t === "area") {
    const r = c.map.regions.find(x => x.id === q.r);
    QS = { q, done: false, ans: regionArea(c.map, r), hint: q.hint, onRight: afterEvid };
    setTimeout(() => $("qNum") && $("qNum").focus(), 50);
  } else {
    QS = { q, done: false, hint: q.verdict ? "看看你剛剛算出來的面積，哪一個說法有證據支持？" : "用剛剛算出的面積比一比。", onRight: afterEvid };
  }
  function afterEvid() {
    DT.cur.i = i + 1;
    if (DT.cur.i >= all.length) nextBtn("真相大白！前往和好工作坊 →", () => goStep(2));
    else nextBtn("下一題", async () => { try { await save(); } catch (e) {} renderEvid(); });
  }
}

/* ---------------- ③ 和好工作坊 ---------------- */
let SEL = null, DRAG = null;
const zoneOf = id => CASE.build.zones.find(z => z.id === id);
function renderBuild() {
  const b = CASE.build;
  $("csBody").innerHTML = `<div class="dt-paper p-4">
      <p class="k-display text-xl">🛠️ ${escapeHtml(b.title)}</p>
      <p class="font-bold text-[#41525E] mt-1">${escapeHtml(b.story)}</p>
      <p class="text-sm font-bold text-[#5B6B78] mt-1">新增圖形 → 拖到方格上 → 點圖形算出面積，算對了才會蓋好。只要符合下面所有條件就過關，怎麼設計都可以！（1 格 = 1 公尺）</p>
    </div>
    <div class="grid lg:grid-cols-[1.4fr_1fr] gap-4 mt-4">
      <div>
        <div class="flex flex-wrap gap-2 mb-2" id="bdPalette">${b.palette.map(s => `<button class="dt-tool" onclick="addShape('${s}')">＋ ${DET_SHAPES[s].icon} ${DET_SHAPES[s].name}</button>`).join("")}</div>
        <div class="dt-board" id="bdBoard"></div>
        <div class="mt-2 flex flex-wrap gap-2" id="bdZoneSum"></div>
      </div>
      <div class="space-y-3">
        <div class="dt-paper p-4" id="bdSel"></div>
        <div class="dt-paper p-4">
          <p class="k-display text-lg">✅ 過關條件</p>
          <ul class="dt-cond mt-2" id="bdConds"></ul>
          <button id="bdDone" onclick="finishBuild()" class="k-btn k-btn--yellow w-full mt-3 py-2.5 text-lg" disabled>完成設計，送出方案</button>
        </div>
      </div>
    </div>`;
  SEL = null;
  drawBoard();
  renderSel();
  renderConds();
}
function boardSvgInner() {
  const b = CASE.build, W = b.w * CELL, H = b.h * CELL;
  let g = "";
  for (let x = 0; x <= b.w; x++) g += `<line x1="${x * CELL}" y1="0" x2="${x * CELL}" y2="${H}" stroke="#BFD3E6" stroke-width="${x % 5 === 0 ? 2 : 1}"/>`;
  for (let y = 0; y <= b.h; y++) g += `<line x1="0" y1="${y * CELL}" x2="${W}" y2="${y * CELL}" stroke="#BFD3E6" stroke-width="${y % 5 === 0 ? 2 : 1}"/>`;
  const fixed = (b.fixed || []).map(f => {
    const [cx, cy] = centroid(f.shape.pts);
    return `<polygon points="${f.shape.pts.map(p => p.map(v => v * CELL).join(",")).join(" ")}" fill="url(#hatch)" stroke="#5B6B78" stroke-width="2.5"/>${svgText(cx * CELL, cy * CELL, f.name, "middle", 13)}`;
  }).join("");
  const shapes = DT.cur.shapes.map((sh, k) => {
    const pts = shapePts(sh), z = zoneOf(sh.z) || CASE.build.zones[0], sel = SEL === k;
    const [cx, cy] = centroid(pts);
    return `<g data-k="${k}" class="cursor-move">
      <polygon data-k="${k}" points="${pts.map(p => p.map(v => v * CELL).join(",")).join(" ")}" fill="${z.color}" fill-opacity="${sh.ok ? 0.92 : 0.35}"
        stroke="#1E2A33" stroke-width="${sel ? 4.5 : 2.5}" ${sh.ok ? "" : 'stroke-dasharray="8 5"'} stroke-linejoin="round"/>
      ${svgText(cx * CELL, cy * CELL, sh.ok ? `${fmt(shapeArea(sh))}㎡` : "？", "middle", sh.ok ? 14 : 20, 'pointer-events="none"')}
    </g>`;
  }).join("");
  return `<defs><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#DDE3EA"/><line x1="0" y1="0" x2="0" y2="10" stroke="#B3BDC7" stroke-width="4"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="#F7FBFF"/>${g}${fixed}${shapes}`;
}
function drawBoard() {
  const b = CASE.build;
  let svg = $("bdBoard").querySelector("svg");
  if (!svg) {
    $("bdBoard").innerHTML = `<svg viewBox="0 0 ${b.w * CELL} ${b.h * CELL}" xmlns="http://www.w3.org/2000/svg"></svg>`;
    svg = $("bdBoard").querySelector("svg");
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
  }
  svg.innerHTML = boardSvgInner();
  renderZoneSum();
}
function svgPoint(e) {
  const svg = $("bdBoard").querySelector("svg");
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  return [p.x / CELL, p.y / CELL];
}
function onDown(e) {
  const k = e.target && e.target.dataset ? e.target.dataset.k : undefined;
  if (k === undefined) { if (SEL !== null) { SEL = null; drawBoard(); renderSel(); } return; }
  e.preventDefault();
  SEL = Number(k);
  const sh = DT.cur.shapes[SEL], [px, py] = svgPoint(e);
  DRAG = { id: e.pointerId, sx: px, sy: py, ox: sh.x, oy: sh.y, moved: false };
  e.currentTarget.setPointerCapture(e.pointerId);
  drawBoard(); renderSel();
}
function onMove(e) {
  if (!DRAG || e.pointerId !== DRAG.id || SEL === null) return;
  const sh = DT.cur.shapes[SEL], [px, py] = svgPoint(e), [sw, shh] = shapeSize(sh), b = CASE.build;
  const nx = Math.max(0, Math.min(Math.max(0, b.w - sw), DRAG.ox + Math.round(px - DRAG.sx)));
  const ny = Math.max(0, Math.min(Math.max(0, b.h - shh), DRAG.oy + Math.round(py - DRAG.sy)));
  if (nx !== sh.x || ny !== sh.y) { sh.x = nx; sh.y = ny; DRAG.moved = true; drawBoard(); renderConds(); }
}
function onUp(e) {
  if (!DRAG || e.pointerId !== DRAG.id) return;
  if (DRAG.moved) saveSoon();
  DRAG = null;
}
function clampIn(sh) {
  const b = CASE.build, [sw, shh] = shapeSize(sh);
  sh.x = Math.max(0, Math.min(Math.max(0, b.w - sw), sh.x));
  sh.y = Math.max(0, Math.min(Math.max(0, b.h - shh), sh.y));
}
function addShape(s) {
  const p = {};
  DET_SHAPES[s].params.forEach(([k, , , , d]) => { p[k] = d; });
  const sh = { s, p, x: 0, y: 0, rot: 0, z: CASE.build.zones[0].id, ok: false };
  fixParams(sh);
  // 找一個空位放
  const b = CASE.build, others = [...(b.fixed || []).map(f => f.shape.pts), ...DT.cur.shapes.map(shapePts)];
  const [sw, shh] = shapeSize(sh);
  outer: for (let y = 0; y <= b.h - shh; y++) for (let x = 0; x <= b.w - sw; x++) {
    sh.x = x; sh.y = y;
    if (!others.some(o => overlaps(shapePts(sh), o))) break outer;
  }
  clampIn(sh);
  DT.cur.shapes.push(sh);
  SEL = DT.cur.shapes.length - 1;
  drawBoard(); renderSel(); renderConds(); saveSoon();
}
function changeParam(k, d) {
  const sh = DT.cur.shapes[SEL];
  const before = JSON.stringify(sh.p);
  sh.p[k] += d;
  fixParams(sh);
  if (JSON.stringify(sh.p) === before) return;
  sh.ok = false;
  clampIn(sh);
  drawBoard(); renderSel(); renderConds(); saveSoon();
}
function rotateSel() { const sh = DT.cur.shapes[SEL]; sh.rot = ((sh.rot || 0) + 1) % 4; clampIn(sh); drawBoard(); renderConds(); saveSoon(); }
function setZone(z) { DT.cur.shapes[SEL].z = z; drawBoard(); renderSel(); renderConds(); saveSoon(); }
function deleteSel() { DT.cur.shapes.splice(SEL, 1); SEL = null; drawBoard(); renderSel(); renderConds(); saveSoon(); }
function renderSel() {
  const box = $("bdSel");
  if (SEL === null || !DT.cur.shapes[SEL]) {
    box.innerHTML = `<p class="k-display text-lg">✋ 選一塊圖形</p><p class="text-sm font-bold text-[#5B6B78] mt-1">點方格上的圖形可以調整大小、旋轉、換區域，還要算出它的面積。</p>`;
    return;
  }
  const sh = DT.cur.shapes[SEL], def = DET_SHAPES[sh.s];
  box.innerHTML = `<div class="flex items-center justify-between gap-2">
      <p class="k-display text-lg">${def.icon} ${def.name}</p>
      <div class="flex gap-1.5"><button class="dt-tool text-sm" onclick="rotateSel()">↻ 旋轉</button><button class="dt-tool text-sm" onclick="deleteSel()">🗑️ 刪除</button></div>
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-2 mt-3">${def.params.map(([k, label]) => `<div class="flex items-center gap-1.5"><span class="text-sm font-bold">${label}</span>
      <span class="dt-step"><button onclick="changeParam('${k}',-1)" aria-label="${label}減少">−</button><span>${sh.p[k]}</span><button onclick="changeParam('${k}',1)" aria-label="${label}增加">＋</button></span></div>`).join("")}</div>
    <div class="flex flex-wrap gap-1.5 mt-3"><span class="text-sm font-bold self-center">屬於：</span>${CASE.build.zones.map(z => `<button class="dt-zone ${sh.z === z.id ? "is-on" : ""}" style="background:${z.color}" onclick="setZone('${z.id}')">${escapeHtml(z.name)}</button>`).join("")}</div>
    <div class="mt-3 pt-3 border-t-2 border-dashed border-[#D9C192]">
      ${sh.ok ? `<p class="font-black text-[#2E7D5B]">✅ 面積 ${fmt(shapeArea(sh))} 平方公尺（${escapeHtml(paramText(sh))}）</p>`
        : `<p class="font-bold text-sm">這塊${def.name}的面積是多少？（${escapeHtml(paramText(sh))}）</p>
          <div class="flex flex-wrap items-center gap-2 mt-2">
            <input id="bdArea" type="text" inputmode="decimal" autocomplete="off" class="k-input w-28 text-center text-xl py-1.5" placeholder="?" onkeydown="if(event.key==='Enter') checkShapeArea()" />
            <span class="font-black">平方公尺</span>
            <button onclick="checkShapeArea()" class="k-btn k-btn--yellow k-btn--sm py-2 px-4">算好了</button>
          </div>
          <p id="bdAreaMsg" class="text-sm font-bold mt-2 min-h-[1.25rem]"></p>`}
    </div>`;
}
function checkShapeArea() {
  const sh = DT.cur.shapes[SEL];
  const raw = $("bdArea").value.trim();
  if (!raw) { $("bdArea").focus(); return; }
  const ok = Math.abs(toNum(raw) - shapeArea(sh)) < 0.001;
  markAnswer(ok);
  if (ok) { sh.ok = true; drawBoard(); renderSel(); renderConds(); saveSoon(); }
  else { $("bdAreaMsg").innerHTML = `<span class="text-[#C0392B]">不太對，再算一次。提示：${areaHint(sh.s)}</span>`; $("bdArea").select(); }
}
function zoneAreas() {
  const m = {}; CASE.build.zones.forEach(z => { m[z.id] = 0; }); m.all = 0;
  DT.cur.shapes.filter(s => s.ok).forEach(s => { const a = shapeArea(s); m[s.z] = (m[s.z] || 0) + a; m.all += a; });
  return m;
}
function renderZoneSum() {
  const a = zoneAreas();
  $("bdZoneSum").innerHTML = CASE.build.zones.map(z => `<span class="dt-zone" style="background:${z.color}">${escapeHtml(z.name)}：${fmt(a[z.id])} ㎡</span>`).join("") +
    `<span class="dt-zone bg-white">合計：${fmt(a.all)} ㎡</span>`;
}
const zName = id => id === "all" ? "全部" : `「${zoneOf(id).name}」`;
function evalConds() {
  const b = CASE.build, a = zoneAreas(), shapes = DT.cur.shapes, okShapes = shapes.filter(s => s.ok);
  const out = [];
  out.push({ ok: shapes.length > 0 && shapes.every(s => s.ok), t: shapes.length ? `每一塊圖形都要算出面積（還有 ${shapes.filter(s => !s.ok).length} 塊沒算）` : "每一塊圖形都要算出面積（還沒有放圖形）" });
  const P = shapes.map(shapePts);
  let clash = false;
  for (let i = 0; i < P.length && !clash; i++) {
    for (let j = i + 1; j < P.length; j++) if (overlaps(P[i], P[j])) { clash = true; break; }
    if (!clash && (b.fixed || []).some(f => overlaps(P[i], f.shape.pts))) clash = true;
  }
  out.push({ ok: !clash, t: b.fixed && b.fixed.length ? `圖形不能重疊，也不能蓋到${b.fixed.map(f => "「" + f.name + "」").join("、")}` : "圖形不能互相重疊" });
  const outside = P.some(p => p.some(([x, y]) => x < 0 || y < 0 || x > b.w + 1e-9 || y > b.h + 1e-9));
  out.push({ ok: !outside, t: "圖形不能超出方格範圍" });
  b.conds.forEach(c => {
    if (c.t === "min") out.push({ ok: a[c.z] >= c.v, t: `${zName(c.z)}至少 ${c.v} 平方公尺（現在 ${fmt(a[c.z])}）` });
    else if (c.t === "max") out.push({ ok: a[c.z] <= c.v && a[c.z] > 0, t: `${zName(c.z)}${c.z === "all" ? "加起來" : ""}不能超過 ${c.v} 平方公尺（現在 ${fmt(a[c.z])}）` });
    else if (c.t === "eq") out.push({ ok: a[c.a] > 0 && Math.abs(a[c.a] - a[c.b]) < 0.001, t: `${zName(c.a)}和${zName(c.b)}面積一樣大（現在 ${fmt(a[c.a])} 和 ${fmt(a[c.b])}）` });
    else if (c.t === "diff") out.push({ ok: a[c.a] > 0 && a[c.b] > 0 && Math.abs(a[c.a] - a[c.b]) <= c.v + 1e-9, t: `${zName(c.a)}和${zName(c.b)}相差不能超過 ${c.v} 平方公尺（現在相差 ${fmt(Math.abs(a[c.a] - a[c.b]))}）` });
    else if (c.t === "use") out.push({ ok: okShapes.some(s => s.s === c.s), t: `至少用到 1 塊${DET_SHAPES[c.s].name}` });
    else if (c.t === "count") { const n = okShapes.filter(s => s.z === c.z).length; out.push({ ok: n >= c.v, t: `${zName(c.z)}至少用 ${c.v} 塊圖形拼起來（現在 ${n} 塊）` }); }
    else if (c.t === "exact") out.push({ ok: Math.abs(a[c.z] - c.v) < 0.001, t: `${zName(c.z)}剛好 ${c.v} 平方公尺（現在 ${fmt(a[c.z])}）` });
    else if (c.t === "times") out.push({ ok: a[c.b] > 0 && Math.abs(a[c.a] - c.v * a[c.b]) < 0.001, t: `${zName(c.a)}的面積是${zName(c.b)}的 ${c.v} 倍（現在 ${fmt(a[c.a])} 和 ${fmt(a[c.b])}）` });
    else if (c.t === "useIn") out.push({ ok: okShapes.some(s => s.s === c.s && s.z === c.z), t: `${zName(c.z)}裡至少要有 1 塊${DET_SHAPES[c.s].name}` });
    else if (c.t === "pieces") out.push({ ok: shapes.length <= c.v, t: `全部最多只能用 ${c.v} 塊圖形（現在 ${shapes.length} 塊）` });
    else if (c.t === "kinds") { const n = new Set(okShapes.map(s => s.s)).size; out.push({ ok: n >= c.v, t: `至少用到 ${c.v} 種不同的圖形（現在 ${n} 種）` }); }
  });
  return out;
}
function renderConds() {
  const list = evalConds();
  $("bdConds").innerHTML = list.map(c => `<li class="${c.ok ? "ok" : "no"}"><span class="ic">${c.ok ? "✓" : "!"}</span><span>${escapeHtml(c.t)}</span></li>`).join("");
  $("bdDone").disabled = !list.every(c => c.ok);
  renderZoneSum();
}

/* ---------------- 破案 ---------------- */
async function finishBuild() {
  if (BUSY || !evalConds().every(c => c.ok)) return;
  BUSY = true;
  clearTimeout(saveTimer);
  const c = CASE, first = !DT.done[c.id], perfect = DT.cur.miss === 0;
  let coins = 0;
  if (first) coins = DET_REWARD.first + (perfect ? DET_REWARD.perfect : 0);
  const prev = DT.done[c.id];
  DT.done[c.id] = { t: Date.now(), perfect: perfect || !!(prev && prev.perfect) };
  DT.cur = null;
  try { await save(coins); } catch (e) { reportError("存檔", e); }
  questEvent(STU, "det_build");
  BUSY = false;
  const nextC = DET_CASES[c.k + 1];
  openDt(`<div class="text-center">
      <div class="dt-badge">${perfect ? "🏅" : "🎖️"}</div>
      <p class="k-display text-2xl mt-2">${perfect ? "完美破案！" : "破案成功！"}</p>
      <p class="font-bold text-[#5B6B78] mt-1">案件 ${c.k + 1}：${escapeHtml(c.title)}</p>
    </div>
    <div class="dt-note mt-4 font-bold leading-relaxed">${escapeHtml(c.ending)}</div>
    <p class="text-center font-black text-lg mt-4">${first ? `獲得 ${coins} 金幣${perfect ? "（全部一次答對，多 " + DET_REWARD.perfect + " 金幣！）" : ""}` : "這個案件之前破過了，這次沒有金幣，但你又練習了一次！"}</p>
    <div class="grid ${nextC && !lockReason(nextC) ? "grid-cols-2" : ""} gap-2 mt-5">
      <button onclick="closeDt(); showHome()" class="k-btn bg-white py-2.5">回到檔案櫃</button>
      ${nextC && !lockReason(nextC) ? `<button onclick="closeDt(); startCase('${nextC.id}')" class="k-btn k-btn--yellow py-2.5">下一個案件 →</button>` : ""}
    </div>`, true);
}

/* ---------------- 彈窗、說明 ---------------- */
function openDt(html, lock) {
  $("modalDtBody").innerHTML = html;
  const m = $("modalDt");
  if (lock) m.dataset.lock = "1"; else delete m.dataset.lock;
  m.classList.remove("hidden");
}
function closeDt() { $("modalDt").classList.add("hidden"); delete $("modalDt").dataset.lock; }
function openHelp(first) {
  openDt(`<p class="k-display text-2xl">🕵️ 怎麼辦案？</p>
    <ol class="mt-3 space-y-3 font-bold leading-relaxed list-decimal pl-6">
      <li><b>蒐證</b>：讀男生和女生的證詞，分辨哪些是<b>事實</b>、哪些是<b>意見</b>，找出<b>刻板印象</b>（例如「女生就是……」「男生都……」），還有他們真正在意的事。</li>
      <li><b>現場鑑識</b>：看現場平面圖，算出各區的<b>面積</b>，用證據判斷誰說的才對。</li>
      <li><b>和好工作坊</b>：自己設計新的場地，把圖形拖到方格上、算出面積。只要<b>符合所有條件</b>就過關，怎麼設計都可以！</li>
    </ol>
    <p class="dt-note mt-4 font-bold">答錯可以再試。第一次破案得 ${DET_REWARD.first} 金幣，全部一次答對再加 ${DET_REWARD.perfect} 金幣。辦到一半離開也沒關係，下次會接著辦。</p>
    <button onclick="closeDt()" class="k-btn k-btn--yellow w-full mt-5 py-3 text-lg">開始辦案！</button>`);
  if (first) { DT.helpSeen = true; save().catch(() => {}); }
}
