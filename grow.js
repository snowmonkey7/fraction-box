/* =========================================================
   夥伴的成長｜遊戲主程式
   - 升等：讀一篇文章（題組），連續答對 2／3／5 題 → 夥伴 +1（最多 +3，每級攻擊 +5%）
   - 融合：兩隻 +3 的野生怪獸（高第、校園）→ 一顆蛋
           65% 屬性組合的專屬夥伴、30% 隨機夥伴、5% 神獸（機率提升器 → 25%）
   - 孵蛋：普通蛋 20 分鐘、神獸蛋 3 小時；加速器 20 金幣縮短 10 分鐘
   資料：夥伴、等級存在 stu.gaudi（caught、everCaught、lv）；蛋和作答紀錄存在 stu.grow
   ========================================================= */
let STU = null, G = null, GR = null, BUSY = false;
let upFilter = "all", fusePick = [null, null], CH = null, eggTimer = null;
const $ = id => document.getElementById(id);
const MIN = 60 * 1000;
const MON = id => anyMon(id);
const isGuardianId = id => String(id).startsWith("g");
const isHeroIdG = id => allHeroes().some(h => h.id === id);
const PASSAGE = {};
GROW_PASSAGES.forEach(p => { PASSAGE[p.id] = p; });

/* ---------------- 資料 ---------------- */
function normGaudi(s) {
  const g = (s.gaudi && typeof s.gaudi === "object") ? s.gaudi : {};
  ["caught", "beaten", "everCaught", "hurt", "restUntil", "lv"].forEach(k => {
    if (!g[k] || typeof g[k] !== "object" || Array.isArray(g[k])) g[k] = {};
  });
  if (!Array.isArray(g.team)) g.team = [];
  s.gaudi = g;
  return g;
}
function normGrow(s) {
  const g = Object.assign({ eggs: [], recent: [], active: null, lockUntil: 0, ans: 0, cor: 0, tries: 0, ups: 0, fails: 0,
    fused: 0, hatched: 0, beasts: 0, boosts: 0, speeds: 0 }, s.grow || {});
  g.helpSeen = !!g.helpSeen;
  ["lockUntil", "ans", "cor", "tries", "ups", "fails", "fused", "hatched", "beasts", "boosts", "speeds"].forEach(k => { g[k] = Math.max(0, Number(g[k]) || 0); });
  if (!Array.isArray(g.eggs)) g.eggs = [];
  g.eggs = g.eggs.filter(e => e && e.id && growMon(e.id));
  // 聖誕禮物盒的道具券用掉幾張
  const gu = (g.gu && typeof g.gu === "object") ? g.gu : {};
  g.gu = { hatch: Math.max(0, Number(gu.hatch) || 0), up: Math.max(0, Number(gu.up) || 0), b55: Math.max(0, Number(gu.b55) || 0) };
  if (!Array.isArray(g.recent)) g.recent = [];
  if (g.active && (typeof g.active !== "object" || !PASSAGE[g.active.p])) g.active = null;
  s.grow = g;
  return g;
}
async function save(fields, coinDelta = 0) {
  await saveGameFields(STU, fields, coinDelta);
  renderCoins();
}
// 重新從雲端讀一次（避免其他分頁改過），再做事情
async function refetch() {
  try {
    const fresh = await fetchStudent(STU.id);
    if (fresh) {
      STU.coins = fresh.coins;
      adoptFields(STU, fresh, ["gaudi", "grow"]); STU.gift = fresh.gift;
      G = normGaudi(STU); GR = normGrow(STU);
      claimGifts();
      setPartnerLv(G.lv, G.caught);
    }
  } catch (e) { /* 讀不到就用手上的 */ }
}

// 聖誕禮物盒：神獸蛋、薰香、書包、特殊角色收進來（收過的不會重複）
function claimGifts() {
  if (typeof giftClaimGaudi !== "function") return false;
  const a = giftClaimGaudi(STU), b = giftClaimGrow(STU);
  G = normGaudi(STU); GR = normGrow(STU);
  setXmasWear(STU);
  return a || b;
}
const ticketLeft = k => (typeof giftItemLeft === "function" ? giftItemLeft(STU, k) : 0);

/* ---------------- 夥伴 ---------------- */
const countOf = id => isGuardianId(id) ? (G.beaten[id] ? 1 : 0) : (Number(G.caught[id]) || 0);
// 我擁有的所有夥伴（神獸、紀念夥伴、守護精靈、野生怪獸、融合夥伴）
function ownedIds() {
  const list = [...GROW_MONS.filter(m => m.kind === "beast"), ...allHeroes(), ...allGuardians(), ...allWild(), ...GROW_MONS.filter(m => m.kind !== "beast")];
  return list.map(m => m.id).filter(id => countOf(id) > 0);
}
function kindLabel(id) {
  const m = MON(id);
  if (isHeroIdG(id)) return "紀念夥伴";
  if (isGuardianId(id)) return "守護精靈";
  if (m.b === "grow") return m.kind === "beast" ? "神獸" : "融合夥伴";
  return RARITY[m.rarity].name;
}
const attrName = id => { const a = growAttrOf(MON(id)); return a ? GROW_ATTRS.find(x => x.id === a).name : ""; };
const canFuse = id => !!growAttrOf(MON(id)) && lvOf(id) >= GROW_MAX_LV && countOf(id) > 0;
const starsHtml = lv => `<span class="gr-stars">${[1, 2, 3].map(i => `<span class="${i <= lv ? "" : "off"}">★</span>`).join("")}</span>`;
function monThumb(id, extraCls = "") {
  return `<div class="k-mon-img border-[2.5px] border-[#1E2A33] ${isBeastId(id) ? "is-beast" : ""} ${extraCls}"><img src="${monsterImg(id)}" alt="" loading="lazy"/></div>`;
}

/* ---------------- 開始 ---------------- */
window.onPageReady = async () => {
  document.querySelectorAll(".jsBoostPrice").forEach(e => (e.textContent = GROW_BOOST_PRICE));
  document.querySelectorAll(".jsEggN").forEach(e => (e.textContent = GROW_EGG_MIN.normal));
  document.querySelectorAll(".jsEggB").forEach(e => (e.textContent = GROW_EGG_MIN.beast / 60));
  document.querySelectorAll(".jsSpeedP").forEach(e => (e.textContent = GROW_SPEED.price));
  document.querySelectorAll(".jsSpeedM").forEach(e => (e.textContent = GROW_SPEED.min));
  STU = await loadSessionStudentOrRedirect();
  if (!STU) return;
  $("viewLoading").classList.add("hidden");
  if (!isGrowOpen(STU)) { $("viewLocked").classList.remove("hidden"); return; }
  G = normGaudi(STU);
  GR = normGrow(STU);
  if (claimGifts()) { try { await save(["gaudi", "grow"]); } catch (e) { reportError("存檔", e); } }
  setPartnerLv(G.lv, G.caught);
  window.addEventListener("giftchange", async () => {
    if (claimGifts()) { try { await save(["gaudi", "grow"]); } catch (e) { reportError("存檔", e); } }
    renderAll();
  });
  $("grStuId").textContent = STU.id;
  $("grStuName").textContent = STU.name || "";
  $("viewGame").classList.remove("hidden");
  renderAll();
  eggTimer = setInterval(tickEggs, 1000);
  // 上次的升等挑戰還沒做完（例如重新整理）：接著做
  if (GR.active && countOf(GR.active.mon) > 0) resumeChallenge();
  else if (GR.active) { GR.active = null; try { await save(["grow"]); } catch (e) {} }
  if (!GR.active && !GR.helpSeen) openHelp(0, true);   // 第一次來：先看遊戲說明
};

function renderCoins() { $("grCoins").textContent = STU.coins || 0; }
function renderAll() {
  renderCoins();
  $("grStatUp").textContent = GR.ups;
  $("grStatEgg").textContent = GR.eggs.length;
  const dexAll = GROW_PAIR_LIST.length + GROW_RAND_LIST.length + GROW_BEAST_TOTAL;
  $("grStatDex").textContent = GROW_MONS.filter(m => G.everCaught[m.id]).length;
  $("grStatDexAll").textContent = dexAll;
  const ready = GR.eggs.filter(e => e.end <= Date.now()).length;
  $("tabEggN").textContent = ready ? `${ready} 顆可孵化` : GR.eggs.length;
  $("tabEggN").classList.toggle("hidden", !GR.eggs.length);
  renderUp();
  renderFuse();
  renderEggs();
  renderDex();
}
function grTab(name) {
  ["up", "fuse", "egg", "dex"].forEach(t => $("pane_" + t).classList.toggle("hidden", t !== name));
  document.querySelectorAll(".k-tab").forEach(b => b.classList.toggle("is-active", b.dataset.tab === name));
}
function openGr(html, lock) {
  $("modalGrBody").innerHTML = html;
  const m = $("modalGr");
  if (lock) m.dataset.lock = "1"; else delete m.dataset.lock;
  m.classList.remove("hidden");
}
function closeGr() { $("modalGr").classList.add("hidden"); delete $("modalGr").dataset.lock; }
function msg(title, text, btn = "知道了") {
  openGr(`<h3 class="k-display text-2xl">${title}</h3><p class="font-bold mt-2 whitespace-pre-line">${text}</p>
    <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-5 py-2.5">${btn}</button>`);
}

/* =========================================================
   夥伴升等
   ========================================================= */
function setUpFilter(f) { upFilter = f; renderUp(); }
function renderUp() {
  document.querySelectorAll("[data-f]").forEach(b => b.classList.toggle("k-btn--yellow", b.dataset.f === upFilter));
  let ids = ownedIds();
  if (upFilter === "can") ids = ids.filter(id => lvOf(id) < GROW_MAX_LV);
  if (upFilter === "max") ids = ids.filter(id => lvOf(id) >= GROW_MAX_LV);
  $("upGrid").innerHTML = ids.map(id => {
    const lv = lvOf(id), m = MON(id);
    return `<button class="gr-mon" onclick="askUpgrade('${id}')" aria-label="幫${m.name}升等">
      ${lv ? `<span class="gr-lv">+${lv}</span>` : ""}
      ${monThumb(id)}
      <div class="text-sm font-bold mt-1 leading-tight">${m.name}</div>
      <div class="mt-0.5">${starsHtml(lv)}</div>
      <div class="text-[11px] font-bold text-[#5B6B78] leading-tight">${kindLabel(id)}・攻擊 ${attackOf(id)}</div>
    </button>`;
  }).join("") || `<p class="col-span-full text-center font-bold text-[#8C9AA6] py-6">${upFilter === "all" ? "還沒有夥伴。先去高第的魔法建築或校園的魔法探險收服夥伴吧！" : "沒有符合的夥伴。"}</p>`;
}
function askUpgrade(id) {
  const lv = lvOf(id), m = MON(id);
  if (lv >= GROW_MAX_LV) {
    msg(`${m.name} 已經 +3 了`, canFuse(id) ? "牠已經是最高等級，可以拿去「夥伴融合」囉！" : "牠已經是最高等級了！");
    return;
  }
  const need = GROW_NEED[lv];
  const before = attackOf(id), after = lvBoost(baseAttackOf(id), lv + 1);
  openGr(`
    <div class="flex items-center gap-4">
      <div class="w-24 shrink-0">${monThumb(id)}</div>
      <div><h3 class="k-display text-2xl">${m.name}</h3>
        <p class="font-bold text-[#5B6B78]">+${lv} → <b class="text-[#C2410C]">+${lv + 1}</b>・攻擊 ${before} → <b class="text-[#2E9E6A]">${after}</b></p></div>
    </div>
    <div class="gr-note mt-4">讀一篇文章，<b>連續答對 ${need} 題</b>就升等成功！答錯一題，這次挑戰就結束（下次會換一篇新文章）。</div>
    <div class="grid grid-cols-2 gap-2 mt-5">
      <button onclick="closeGr()" class="k-btn bg-white py-2.5">再想想</button>
      <button onclick="startChallenge('${id}')" class="k-btn k-btn--yellow py-2.5">開始挑戰</button>
    </div>
    ${ticketLeft("up") ? `<button onclick="useUpTicket('${id}')" class="k-btn k-btn--tomato w-full mt-2 py-2.5">⬆️ 用夥伴直升券直接 +1（還有 ${ticketLeft("up")} 張）</button>` : ""}`);
}
// 聖誕禮物盒的「夥伴直升券」：不用答題直接 +1
async function useUpTicket(id) {
  if (BUSY) return;
  BUSY = true;
  await refetch();
  const lv = lvOf(id);
  if (ticketLeft("up") <= 0 || countOf(id) <= 0 || lv >= GROW_MAX_LV) {
    BUSY = false; renderAll();
    msg("不能使用", ticketLeft("up") <= 0 ? "你沒有夥伴直升券了。" : "這隻夥伴已經是 +3，或已經不在了。");
    return;
  }
  G.lv[id] = lv + 1;
  GR.gu.up += 1;
  try { await save(["gaudi", "grow"]); }
  catch (e) { reportError("存檔", e); BUSY = false; await refetch(); renderAll(); return; }
  BUSY = false;
  setPartnerLv(G.lv, G.caught);
  renderAll();
  const m = MON(id);
  openGr(`<div class="text-center"><div class="w-32 mx-auto gr-pop">${monThumb(id)}</div>
    <h3 class="k-display text-3xl mt-3">${m.name} 變成 +${lv + 1}！</h3>
    <p class="font-bold text-[#5B6B78] mt-1">攻擊變成 ${attackOf(id)}・夥伴直升券還有 ${ticketLeft("up")} 張</p>
    <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-5 py-2.5">太棒了！</button></div>`);
}
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pickPassage() {
  const fresh = GROW_PASSAGES.filter(p => !GR.recent.includes(p.id));
  const pool = fresh.length ? fresh : GROW_PASSAGES;
  return pool[Math.floor(Math.random() * pool.length)];
}
async function startChallenge(id) {
  if (BUSY) return;
  closeGr();
  const lv = lvOf(id);
  if (lv >= GROW_MAX_LV || countOf(id) <= 0) return;
  const need = GROW_NEED[lv];
  const p = pickPassage();
  const qi = shuffle(p.qs.map((_, i) => i)).slice(0, need).sort((a, b) => a - b);
  GR.active = { mon: id, p: p.id, qi, i: 0, lv, t: Date.now() };
  GR.tries += 1;
  GR.recent = GR.recent.filter(x => x !== p.id).concat([p.id]).slice(-12);
  BUSY = true;
  try { await save(["grow"]); } catch (e) { reportError("存檔", e); }
  BUSY = false;
  resumeChallenge();
}
function resumeChallenge() {
  const a = GR.active;
  CH = { answered: false };
  const p = PASSAGE[a.p], m = MON(a.mon);
  $("viewGame").classList.add("hidden");
  $("viewChallenge").classList.remove("hidden");
  window.scrollTo(0, 0);
  $("chImg").src = monsterImg(a.mon);
  $("chName").textContent = `${m.name} 的升等挑戰`;
  $("chGoal").textContent = `+${a.lv} → +${a.lv + 1}：連續答對 ${a.qi.length} 題`;
  $("chTitle").textContent = p.title;
  $("chText").innerHTML = p.text.split("\n").map(t => `<p>${escapeHtml(t)}</p>`).join("");
  showQ();
}
function renderSteps() {
  const a = GR.active;
  $("chSteps").innerHTML = a.qi.map((_, k) => `<span class="${k < a.i ? "is-on" : k === a.i ? "is-now" : ""}">${k < a.i ? "✓" : k + 1}</span>`).join("");
}
function showQ() {
  const a = GR.active, p = PASSAGE[a.p], q = p.qs[a.qi[a.i]];
  CH.answered = false;
  renderSteps();
  $("chNo").textContent = `第 ${a.i + 1} / ${a.qi.length} 題`;
  $("chQ").textContent = q.q;
  const opts = shuffle(q.o.map((t, k) => ({ t, ok: k === 0 })));
  $("chOpts").innerHTML = opts.map((o, k) => `<button class="k-opt" data-ok="${o.ok ? 1 : 0}" onclick="answerQ(this)"><span class="k-opt-key">${"ABCD"[k]}</span><span class="k-opt-txt">${escapeHtml(o.t)}</span></button>`).join("");
  $("chFeedback").classList.add("hidden");
  $("chNext").classList.add("hidden");
  $("chQuit").classList.remove("hidden");
}
async function answerQ(btn) {
  if (!CH || CH.answered || BUSY || !GR.active) return;
  CH.answered = true;
  const a = GR.active, q = PASSAGE[a.p].qs[a.qi[a.i]];
  const ok = btn.dataset.ok === "1";
  document.querySelectorAll("#chOpts .k-opt").forEach(b => { b.disabled = true; if (b.dataset.ok === "1") b.classList.add("is-right"); });
  if (!ok) btn.classList.add("is-wrong");
  GR.ans += 1;
  $("chQuit").classList.add("hidden");
  BUSY = true;
  try {
    if (ok) {
      GR.cor += 1;
      a.i += 1;
      renderSteps();
      if (a.i >= a.qi.length) {
        // 升等成功
        const id = a.mon, to = Math.min(GROW_MAX_LV, a.lv + 1);
        if (countOf(id) > 0) G.lv[id] = Math.max(lvOf(id), to);
        GR.ups += 1;
        GR.active = null;
        await save(["gaudi", "grow"]);
        questEvent(STU, "grow_up");
        feedback(true, `全部答對了！`);
        $("chNext").textContent = "看看升等的夥伴";
        $("chNext").onclick = () => finishChallenge(id, to);
      } else {
        await save(["grow"]);
        feedback(true, `答對了！還要再答對 ${a.qi.length - a.i} 題。`);
        $("chNext").textContent = "下一題";
        $("chNext").onclick = nextQ;
      }
    } else {
      GR.fails += 1;
      GR.active = null;
      await save(["grow"]);
      const mon = a.mon;
      feedback(false, `正確答案是：${q.o[0]}\n這次挑戰沒有成功，可以馬上再挑戰一次（會換一篇新文章）。`);
      $("chFeedback").insertAdjacentHTML("beforeend", `<div class="flex flex-wrap gap-2 mt-3">
        <button onclick="startChallenge('${mon}')" class="k-btn k-btn--yellow px-5 py-2">馬上再挑戰</button>
        <button onclick="backToGame()" class="k-btn bg-white px-5 py-2">回到夥伴</button></div>`);
      BUSY = false;
      return;
    }
  } catch (e) { reportError("存檔", e); }
  BUSY = false;
  $("chNext").classList.remove("hidden");
}
function feedback(ok, text) {
  const f = $("chFeedback");
  f.className = "mt-4 p-4 rounded-2xl border-[3px] border-[#1E2A33] " + (ok ? "bg-[#DDF5E7]" : "bg-[#FFE3DE]");
  f.innerHTML = `<b class="k-display text-xl">${ok ? "答對了！" : "可惜答錯了"}</b><p class="font-bold mt-1 whitespace-pre-line">${escapeHtml(text)}</p>`;
}
function nextQ() { if (GR.active) showQ(); }
async function quitChallenge() {
  if (BUSY || !GR.active) return;
  if (!confirm("確定要放棄這次挑戰嗎？下次會換一篇新文章。")) return;
  GR.active = null;
  GR.fails += 1;
  BUSY = true;
  try { await save(["grow"]); } catch (e) { reportError("存檔", e); }
  BUSY = false;
  backToGame();
}
function backToGame() {
  CH = null;
  $("viewChallenge").classList.add("hidden");
  $("viewGame").classList.remove("hidden");
  renderAll();
  window.scrollTo(0, 0);
}
function finishChallenge(id, to) {
  backToGame();
  const m = MON(id);
  openGr(`<div class="text-center">
      <div class="w-40 mx-auto gr-pop">${monThumb(id)}</div>
      <h3 class="k-display text-3xl mt-3">${m.name} 升到 +${to} 了！</h3>
      <div class="mt-1 text-2xl">${starsHtml(to)}</div>
      <p class="font-bold mt-2">攻擊變成 <b class="text-[#2E9E6A] text-xl">${attackOf(id)}</b>（在高第、校園和 PvP 自訂對戰都有效；公平競技不算等級）</p>
      ${to >= GROW_MAX_LV && growAttrOf(m) ? `<p class="font-bold text-[#C2410C] mt-2">已經 +3，可以拿去融合了！</p>` : ""}
      <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-5 py-2.5">太棒了</button></div>`);
}

/* =========================================================
   夥伴融合
   ========================================================= */
// 同一種夥伴放兩次，要有 2 隻以上
function pickCount(id) { return fusePick.filter(x => x === id).length; }
function renderFuse() {
  if (!$("fuseGrid")) return;
  // 放進去的夥伴如果已經不能融合（例如被別的分頁用掉），就拿出來
  fusePick = fusePick.map(id => (id && canFuse(id) && countOf(id) >= pickCount(id)) ? id : null);
  const slot = (k) => {
    const id = fusePick[k], el = $(k ? "slotB" : "slotA");
    el.classList.toggle("is-on", !!id);
    el.innerHTML = id
      ? `<div class="w-20">${monThumb(id)}</div><div class="text-sm font-bold mt-1">${MON(id).name}</div><div class="text-[11px] font-bold text-[#5B6B78]">${attrName(id)}・點一下拿出來</div>`
      : `<div class="text-3xl">🥚</div><div class="text-sm font-bold text-[#5B6B78] mt-1">從下面選一隻 +3 夥伴</div>`;
  };
  slot(0); slot(1);
  const t55n = ticketLeft("b55");
  $("t55Box").classList.toggle("hidden", !t55n);
  $("t55N").textContent = t55n;
  if (!t55n) $("t55Chk").checked = false;
  const t55 = $("t55Chk").checked;
  if (t55) $("boostChk").checked = false;
  const boost = $("boostChk").checked || t55;
  $("oddsHead").textContent = t55 ? "用 55% 券" : "用提升器";
  const R0 = growRates(false), R1 = growRates(t55 ? "t55" : true);
  const pct = x => (Math.round(x * 1000) / 10) + "%";
  $("oddsBody").innerHTML = [
    ["這個組合的專屬夥伴", R0.pair, R1.pair],
    ["隨機夥伴（15 種之一）", R0.rand, R1.rand],
    ["神獸蛋 ✨", R0.beast, R1.beast]
  ].map(([n, a, b]) => `<tr><td>${n}</td><td class="${boost ? "text-[#9AA8B4]" : ""}">${pct(a)}</td><td class="${boost ? "text-[#C2410C]" : "text-[#9AA8B4]"}">${pct(b)}</td></tr>`).join("");
  const ready = fusePick[0] && fusePick[1];
  const cost = boost && !t55 ? GROW_BOOST_PRICE : 0;
  $("btnFuse").disabled = !ready;
  $("btnFuse").style.opacity = ready ? "" : ".55";
  $("btnFuse").textContent = ready ? (cost ? `開始融合（${cost} 金幣）` : "開始融合") : "先放進兩隻夥伴";
  const list = ownedIds().filter(canFuse);
  $("fuseGrid").innerHTML = list.map(id => {
    const used = pickCount(id), left = countOf(id) - used;
    return `<button class="gr-mon ${used ? "is-pick" : ""}" ${left > 0 ? `onclick="pickFuse('${id}')"` : "disabled"}>
      <span class="gr-lv">+3</span>
      ${monThumb(id)}
      <div class="text-sm font-bold mt-1 leading-tight">${MON(id).name}${countOf(id) > 1 ? ` ×${countOf(id)}` : ""}</div>
      <div class="text-[11px] font-bold text-[#5B6B78] leading-tight">${attrName(id)}</div>
    </button>`;
  }).join("") || `<p class="col-span-full text-center font-bold text-[#8C9AA6] py-6">還沒有 +3 的怪獸。先到「夥伴升等」幫高第或校園收服的怪獸升到 +3 吧！</p>`;
}
function pickFuse(id) {
  if (countOf(id) - pickCount(id) <= 0) return;
  const k = fusePick[0] ? 1 : 0;   // 先放左邊；左邊有了就放（換掉）右邊
  fusePick[k] = id;
  renderFuse();
}
function clearSlot(k) { fusePick[k] = null; renderFuse(); }
function askFuse() {
  const [a, b] = fusePick;
  if (!a || !b) return;
  const t55 = $("t55Chk").checked && ticketLeft("b55") > 0;
  const boost = !t55 && $("boostChk").checked;
  if (boost && (STU.coins || 0) < GROW_BOOST_PRICE) { msg("金幣不夠", `機率提升器要 ${GROW_BOOST_PRICE} 金幣，你現在有 ${STU.coins || 0} 金幣。\n可以不用提升器直接融合。`); return; }
  openGr(`
    <h3 class="k-display text-2xl">確定要融合嗎？</h3>
    <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mt-3">
      <div class="text-center"><div class="w-24 mx-auto">${monThumb(a)}</div><div class="font-bold text-sm mt-1">${MON(a).name}</div></div>
      <span class="gr-plus">＋</span>
      <div class="text-center"><div class="w-24 mx-auto">${monThumb(b)}</div><div class="font-bold text-sm mt-1">${MON(b).name}</div></div>
    </div>
    <div class="gr-note mt-4">這兩隻夥伴會各少 1 隻，而且這兩種夥伴的等級會回到 +0。${boost ? `<br/>使用機率提升器：花 <b>${GROW_BOOST_PRICE}</b> 金幣，神獸蛋機率 ${Math.round(GROW_BOOST_BEAST * 100)}%。` : ""}${t55 ? `<br/>使用神獸蛋 55% 券（用掉 1 張）：神獸蛋機率 ${Math.round(GROW_TICKET_BEAST * 100)}%。` : ""}</div>
    <div class="grid grid-cols-2 gap-2 mt-5">
      <button onclick="closeGr()" class="k-btn bg-white py-2.5">再想想</button>
      <button onclick="doFuse()" class="k-btn k-btn--yellow py-2.5">融合！</button>
    </div>`);
}
async function doFuse() {
  if (BUSY) return;
  const [a, b] = fusePick;
  const useT55 = $("t55Chk").checked;
  const boost = !useT55 && $("boostChk").checked;
  BUSY = true;
  openGr(`<p class="k-display text-2xl text-center py-6">融合中…</p>`, true);
  await refetch();
  // 檢查最新的資料：兩隻都還在、都是 +3
  const okA = canFuse(a), okB = canFuse(b), enough = a === b ? countOf(a) >= 2 : true;
  if (!okA || !okB || !enough) {
    BUSY = false; fusePick = [null, null]; renderAll();
    msg("不能融合", "這兩隻夥伴已經不是 +3，或數量不夠了。請重新選擇。");
    return;
  }
  if (boost && (STU.coins || 0) < GROW_BOOST_PRICE) { BUSY = false; renderAll(); msg("金幣不夠", `機率提升器要 ${GROW_BOOST_PRICE} 金幣。`); return; }
  if (useT55 && ticketLeft("b55") <= 0) { BUSY = false; renderAll(); msg("不能使用", "你沒有神獸蛋 55% 券了。"); return; }
  const res = growRoll(growAttrOf(MON(a)), growAttrOf(MON(b)), useT55 ? "t55" : boost);
  const beast = res.kind === "beast";
  // 用掉兩隻夥伴
  [a, b].forEach(id => {
    G.caught[id] = Math.max(0, (Number(G.caught[id]) || 0) - 1);
    delete G.lv[id];
    if (!G.caught[id]) { G.team = G.team.filter(x => x !== id); delete G.hurt[id]; }
  });
  const now = Date.now();
  const egg = { k: now.toString(36) + Math.random().toString(36).slice(2, 6), id: res.id, beast, t0: now, end: now + (beast ? GROW_EGG_MIN.beast : GROW_EGG_MIN.normal) * MIN, from: [a, b], boost: useT55 ? 2 : boost ? 1 : 0 };
  GR.eggs.push(egg);
  GR.fused += 1;
  if (boost) GR.boosts += 1;
  if (useT55) GR.gu.b55 += 1;
  try {
    await save(["gaudi", "grow"], boost ? -GROW_BOOST_PRICE : 0);
  } catch (e) {
    reportError("融合存檔", e);
    BUSY = false; await refetch(); renderAll(); closeGr();
    return;
  }
  BUSY = false;
  questEvent(STU, "grow_fuse");
  fusePick = [null, null];
  $("boostChk").checked = false;
  $("t55Chk").checked = false;
  renderAll();
  openGr(`<div class="gr-reveal ${beast ? "gr-reveal--beast" : "gr-reveal--normal"}">
      <div class="w-32 mx-auto gr-pop">${eggSvg(beast)}</div>
      <h3 class="k-display text-3xl mt-3">${beast ? "出現了神獸蛋！" : "得到一顆普通蛋！"}</h3>
      <p class="font-bold mt-2">${beast ? "蛋殼閃著金光，裡面一定是非常厲害的神獸！" : "蛋殼暖暖的，好像有東西在裡面動。"}</p>
      <p class="font-bold mt-1">孵化時間：${beast ? GROW_EGG_MIN.beast / 60 + " 小時" : GROW_EGG_MIN.normal + " 分鐘"}</p>
    </div>
    <div class="grid grid-cols-2 gap-2 mt-4">
      <button onclick="closeGr()" class="k-btn bg-white py-2.5">繼續融合</button>
      <button onclick="closeGr(); grTab('egg')" class="k-btn k-btn--yellow py-2.5">去孵蛋室</button>
    </div>`);
}

/* =========================================================
   孵蛋室
   ========================================================= */
function eggSvg(beast, ready) {
  if (beast) return `<svg class="gr-egg ${ready ? "is-ready" : ""}" viewBox="0 0 84 100" aria-hidden="true">
      <defs><radialGradient id="bg${ready ? 1 : 0}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#4B3C86"/><stop offset="1" stop-color="#17112E"/></radialGradient></defs>
      <ellipse cx="42" cy="58" rx="40" ry="42" fill="#FFD86B" opacity=".25"/>
      <path d="M42 4C22 4 6 38 6 60a36 36 0 0 0 72 0C78 38 62 4 42 4z" fill="url(#bg${ready ? 1 : 0})" stroke="#1E2A33" stroke-width="3"/>
      <path d="M18 52l9 6 8-8 8 9 9-8 9 7 7-5" fill="none" stroke="#FFD86B" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="30" cy="30" r="3" fill="#FFE9A8"/><circle cx="56" cy="40" r="2.2" fill="#FFE9A8"/><circle cx="48" cy="76" r="2.6" fill="#FFE9A8"/><circle cx="24" cy="72" r="1.8" fill="#FFE9A8"/>
    </svg>`;
  return `<svg class="gr-egg ${ready ? "is-ready" : ""}" viewBox="0 0 84 100" aria-hidden="true">
      <path d="M42 4C22 4 6 38 6 60a36 36 0 0 0 72 0C78 38 62 4 42 4z" fill="#FFF4DA" stroke="#1E2A33" stroke-width="3"/>
      <ellipse cx="30" cy="40" rx="7" ry="5" fill="#9ED9B8"/><ellipse cx="55" cy="58" rx="9" ry="6" fill="#9ED9B8"/><ellipse cx="33" cy="76" rx="6" ry="4" fill="#9ED9B8"/><ellipse cx="52" cy="30" rx="4" ry="3" fill="#9ED9B8"/>
      <path d="M22 30c3-8 8-14 12-16" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
}
function fmtLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h} 小時 ${m} 分` : `${m} 分 ${String(ss).padStart(2, "0")} 秒`;
}
function renderEggs() {
  const now = Date.now();
  const hatchN = ticketLeft("hatch");
  $("eggList").innerHTML = GR.eggs.map(e => {
    const total = e.end - e.t0, done = Math.min(1, Math.max(0, (now - e.t0) / Math.max(1, total)));
    const ready = e.end <= now;
    return `<div class="gr-egg-card ${e.beast ? "is-beast" : ""}" data-k="${e.k}">
      ${eggSvg(e.beast, ready)}
      <div class="flex-1 min-w-0">
        <p class="k-display text-xl">${e.gift === "b4" ? "四大神獸蛋" : e.gift === "b12" ? "十二星座神獸蛋" : e.beast ? "神獸蛋" : "普通蛋"}</p>
        <p class="text-sm font-bold opacity-80 jsLeft">${ready ? "可以孵化了！" : "還要 " + fmtLeft(e.end - now)}</p>
        <div class="gr-bar mt-2"><div class="jsBar" style="width:${Math.round(done * 100)}%"></div></div>
        <div class="flex flex-wrap gap-2 mt-3">
          ${ready
            ? `<button onclick="hatch('${e.k}')" class="k-btn k-btn--yellow px-5 py-2">孵化！</button>`
            : `<button onclick="speedUp('${e.k}')" class="k-btn k-btn--sm bg-white">加速器 −${GROW_SPEED.min} 分（${GROW_SPEED.price} 金幣）</button>${hatchN ? `<button onclick="useHatchTicket('${e.k}')" class="k-btn k-btn--sm k-btn--yellow">⏰ 孵化完成券（還有 ${hatchN} 張）</button>` : ""}`}
        </div>
      </div>
    </div>`;
  }).join("") || `<p class="col-span-full text-center font-bold text-[#8C9AA6] py-8">孵蛋室空空的。到「夥伴融合」把兩隻 +3 的夥伴融合成一顆蛋吧！</p>`;
}
// 每秒更新倒數；有蛋剛好可以孵化時，整個重畫
function tickEggs() {
  if (!GR) return;
  const now = Date.now();
  let redraw = false;
  GR.eggs.forEach(e => {
    const card = document.querySelector(`.gr-egg-card[data-k="${e.k}"]`);
    if (!card) return;
    const ready = e.end <= now;
    if (ready && !card.querySelector(".is-ready")) { redraw = true; return; }
    const left = card.querySelector(".jsLeft"), bar = card.querySelector(".jsBar");
    if (left && !ready) left.textContent = "還要 " + fmtLeft(e.end - now);
    if (bar) bar.style.width = Math.round(Math.min(1, (now - e.t0) / Math.max(1, e.end - e.t0)) * 100) + "%";
  });
  if (redraw) renderAll();
}
async function speedUp(k) {
  if (BUSY) return;
  const e = GR.eggs.find(x => x.k === k);
  if (!e || e.end <= Date.now()) return;
  if ((STU.coins || 0) < GROW_SPEED.price) { msg("金幣不夠", `加速器要 ${GROW_SPEED.price} 金幣，你現在有 ${STU.coins || 0} 金幣。`); return; }
  BUSY = true;
  e.end = Math.max(Date.now(), e.end - GROW_SPEED.min * MIN);
  GR.speeds += 1;
  try { await save(["grow"], -GROW_SPEED.price); }
  catch (err) { reportError("存檔", err); e.end += GROW_SPEED.min * MIN; GR.speeds -= 1; }
  BUSY = false;
  renderAll();
}
// 聖誕禮物盒的「孵化完成券」：這顆蛋馬上可以孵化
async function useHatchTicket(k) {
  if (BUSY) return;
  BUSY = true;
  await refetch();
  const e = GR.eggs.find(x => x.k === k);
  if (!e || e.end <= Date.now() || ticketLeft("hatch") <= 0) { BUSY = false; renderAll(); return; }
  const old = e.end;
  e.end = Date.now();
  GR.gu.hatch += 1;
  try { await save(["grow"]); }
  catch (err) { reportError("存檔", err); e.end = old; GR.gu.hatch -= 1; BUSY = false; renderAll(); return; }
  BUSY = false;
  renderAll();
  hatch(k);
}
async function hatch(k) {
  if (BUSY) return;
  BUSY = true;
  await refetch();
  const e = GR.eggs.find(x => x.k === k);
  if (!e || e.end > Date.now()) { BUSY = false; renderAll(); return; }
  const id = e.id, first = !G.everCaught[id];
  GR.eggs = GR.eggs.filter(x => x.k !== k);
  G.caught[id] = (Number(G.caught[id]) || 0) + 1;
  G.everCaught[id] = true;
  GR.hatched += 1;
  if (e.beast) GR.beasts += 1;
  try { await save(["gaudi", "grow"]); }
  catch (err) { reportError("孵化存檔", err); BUSY = false; await refetch(); renderAll(); return; }
  BUSY = false;
  renderAll();
  showHatch(id, e.beast, first);
}
function showHatch(id, beast, first) {
  const m = MON(id), sk = SKILLS[m.skill];
  const pic = beast
    ? `<div class="gr-beast-frame w-56 sm:w-64 mx-auto gr-pop"><img src="${monsterImg(id)}" alt="${m.name}"/></div>`
    : `<div class="w-48 mx-auto gr-pop">${monThumb(id)}</div>`;
  openGr(`<div class="gr-reveal ${beast ? "gr-reveal--beast" : "gr-reveal--normal"}">
      <p class="k-display text-lg ${beast ? "text-[#FFD86B]" : "text-[#2E7D5B]"}">${beast ? (first ? "✦ 神獸降臨 ✦" : "✦ 神獸升星 ✦") : first ? "新夥伴誕生！" : "又孵出一隻！"}</p>
      <div class="mt-3">${pic}</div>
      <h3 class="k-display text-4xl mt-4">${m.name}${beast && starOf(id) ? ` <span class="text-2xl text-[#FFD86B]">✦${starOf(id)}</span>` : ""}</h3>
      ${beast && !first ? `<p class="font-black mt-1 text-[#FFD86B]">又得到一隻 ${m.name}！星等升到 ✦${starOf(id)}，攻擊 +${GROW_STAR_ATK}</p>` : ""}
      <p class="font-bold mt-1">${beast ? "神獸" : "融合夥伴"}・攻擊 ${attackOf(id)}・${maxHeartsOf(id)} 顆愛心</p>
      ${sk ? `<p class="font-bold mt-2 text-sm">招式「${sk.name}」：${sk.desc}</p>` : ""}
    </div>
    <p class="text-sm font-bold text-[#5B6B78] mt-3">牠已經加入你的夥伴，在高第的魔法建築、校園的魔法探險和 PvP 都能出戰。${beast ? `神獸倒下時會休息 ${GROW_REST_HOURS} 小時，不會消失；重複得到同一隻神獸，星等 +1（攻擊 +${GROW_STAR_ATK}，沒有上限）。` : "融合夥伴倒下就會消失，不過可以再融合得到。"}</p>
    <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-4 py-2.5">太棒了！</button>`);
}

/* =========================================================
   融合圖鑑（不顯示配方）
   ========================================================= */
const everOwnedG = id => isGuardianId(id) ? !!G.beaten[id] : !!G.everCaught[id];   // 曾經得到過（守護精靈、紀念夥伴看 beaten）
function dexCard(id) {
  const seen = everOwnedG(id), m = MON(id);
  if (!seen && !isGrowId(id) && !isHeroIdG(id))   // 其他遊戲的怪獸、守護精靈：顯示剪影
    return `<div class="text-center"><div class="k-mon-img border-[2.5px] border-[#1E2A33]"><img src="${silhouetteImg(id)}" alt="還沒收服" loading="lazy"/></div><div class="text-xs font-bold mt-1 text-[#8C9AA6]">？？？</div></div>`;
  if (!seen) return `<div class="text-center"><div class="gr-dex-q">？</div><div class="text-xs font-bold mt-1 text-[#8C9AA6]">？？？</div></div>`;
  return `<button class="text-center block w-full" onclick="dexInfo('${id}')">${monThumb(id)}<div class="text-xs font-bold mt-1 leading-tight">${m.name}</div></button>`;
}
// 圖鑑分類：一次只顯示一個分類（點上面的分類按鈕切換）
let dexCat = null;
function renderDex() {
  const cats = [];
  const grid = (ids, cls = "grid-cols-4 sm:grid-cols-7 md:grid-cols-10") => `<div class="grid ${cls} gap-2 mt-2">${ids.filter(id => MON(id)).map(id => dexCard(id)).join("")}</div>`;
  const beasts = GROW_MONS.filter(m => m.kind === "beast");
  const soon = Math.max(0, GROW_BEAST_TOTAL - beasts.length);
  cats.push({ key: "beast", game: "grow", label: "神獸", ids: beasts.map(m => m.id), total: GROW_BEAST_TOTAL,
    html: `<p class="k-display text-xl">神獸</p><div class="grid grid-cols-4 sm:grid-cols-8 gap-2.5 mt-2">${beasts.map(m => dexCard(m.id)).join("")}${Array.from({ length: soon }, () => `<div class="text-center"><div class="gr-dex-q" style="font-size:.85rem">即將登場</div><div class="text-xs font-bold mt-1 text-[#8C9AA6]">？？？</div></div>`).join("")}</div>` });
  // 圖鑑用固定的打亂順序排列，看位置猜不出配方
  const fuse = (allDexGroups().find(x => x.game === "grow" && x.title === "融合夥伴") || { ids: [] }).ids;
  cats.push({ key: "fuse", game: "grow", label: "融合夥伴", ids: fuse,
    html: `<p class="k-display text-xl">融合夥伴</p><p class="text-sm font-bold text-[#5B6B78]">不同屬性的夥伴組合，會融合出不同的專屬夥伴；也有機會遇到神祕的隨機夥伴。</p>${grid(fuse)}` });
  // 其他遊戲的夥伴：高第、校園、冬至限定（活動期間或收服過才顯示）、紀念夥伴
  allDexGroups().filter(x => x.game === "gaudi" || x.game === "campus" || x.game === "hero" ||
    (x.game === "ty" && (tyActive() || x.ids.some(id => G.everCaught[id])))).forEach(x => {
    const note = x.game === "gaudi" || x.game === "campus" ? `<p class="text-sm font-bold text-[#5B6B78]">在〈${DEX_GAME_NAME[x.game]}〉收服或打敗得到。收服過的夥伴也能拿來升等、融合。</p>` : "";
    cats.push({ key: x.game + ":" + x.title, game: x.game === "ty" ? "campus" : x.game, label: x.title, ids: x.ids,
      html: `<p class="k-display text-xl">${x.title} <span class="text-sm text-[#5B6B78]">${x.sub}</span></p>${note}${grid(x.ids)}` });
  });
  if (!cats.some(c => c.key === dexCat)) {
    try { dexCat = sessionStorage.getItem("kz_dexcat_grow"); } catch (e) {}
    if (!cats.some(c => c.key === dexCat)) dexCat = cats[0].key;
  }
  const GAME_LABEL = { grow: "夥伴的成長（這個遊戲）", gaudi: "高第的魔法建築", campus: "校園的魔法探險", hero: "紀念夥伴" };
  const btn = c => {
    const got = c.ids.filter(id => MON(id) && everOwnedG(id)).length, all = c.total || c.ids.filter(id => MON(id)).length;
    const on = c.key === dexCat;
    return `<button type="button" onclick="pickDexCat('${c.key}')" class="k-btn k-btn--sm ${on ? "k-btn--yellow" : "bg-white"}" style="${on ? "" : "opacity:.85"}" aria-pressed="${on}">${c.label}<span class="ml-1 text-xs opacity-70">${got}/${all}</span></button>`;
  };
  $("dexTabs").innerHTML = ["grow", "gaudi", "campus", "hero"].map(g => {
    const list = cats.filter(c => c.game === g);
    return list.length ? `<div><p class="text-xs font-bold text-[#5B6B78] mb-1">${GAME_LABEL[g]}</p><div class="flex flex-wrap gap-2">${list.map(btn).join("")}</div></div>` : "";
  }).join("");
  $("dexBody").innerHTML = cats.find(c => c.key === dexCat).html;
}
function pickDexCat(key) {
  dexCat = key;
  try { sessionStorage.setItem("kz_dexcat_grow", key); } catch (e) {}
  renderDex();
}
// 其他遊戲的夥伴：來自哪裡
function dexPlace(m) {
  if (isHeroIdG(m.id)) return m.id === "gHero" ? "高第的魔法建築・紀念夥伴" : "校園的魔法探險・紀念夥伴";
  if (m.b === "tangyuan") return "冬至限定";
  if (m.b === "special") return "校園的魔法探險・特殊角色";
  const b = BUILDINGS.find(x => x.id === m.b);
  if (b) return "高第的魔法建築・" + b.name;
  const r = (typeof ROOMS !== "undefined") && ROOMS.find(x => x.id === m.b);
  return r ? "校園的魔法探險・" + r.name : "";
}
function dexInfo(id) {
  if (!isGrowId(id)) return dexInfoOther(id);
  const m = MON(id), sk = SKILLS[m.skill], beast = isBeastId(id), n = countOf(id);
  openGr(`<div class="text-center">
      ${beast ? `<div class="gr-beast-frame w-52 mx-auto"><img src="${monsterImg(id)}" alt=""/></div>` : `<div class="w-44 mx-auto">${monThumb(id)}</div>`}
      <h3 class="k-display text-3xl mt-3">${m.name}${lvOf(id) ? ` <span class="k-chip k-chip--yellow align-middle">+${lvOf(id)}</span>` : ""}${beast && starOf(id) ? ` <span class="k-chip align-middle" style="background:#7A4FD0;color:#fff">✦${starOf(id)}</span>` : ""}</h3>
      <p class="font-bold text-[#5B6B78]">${beast ? "神獸" : "融合夥伴"}・攻擊 ${attackOf(id)}・${maxHeartsOf(id)} 顆愛心・${beast ? (n ? `星等 ✦${starOf(id)}` : "還沒有") : `現在有 ${n} 隻`}</p>
      ${beast ? `<p class="text-xs font-bold text-[#7A4FD0] mt-1">重複得到同一隻神獸：星等 +1、攻擊 +${GROW_STAR_ATK}（沒有上限）</p>` : ""}
      ${sk ? `<div class="gr-note text-left mt-3"><b>招式「${sk.name}」</b><br/>${sk.desc}（每場戰鬥可以用一次）</div>` : ""}
      <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-4 py-2.5">關閉</button></div>`);
}

// 其他遊戲的夥伴（高第、校園、冬至、紀念夥伴）的資料
function dexInfoOther(id) {
  const m = MON(id), sk = m.skill && SKILLS[m.skill], n = countOf(id), guard = isGuardianId(id);
  openGr(`<div class="text-center">
      <div class="w-44 mx-auto">${monThumb(id)}</div>
      <h3 class="k-display text-3xl mt-3">${m.name}${lvOf(id) ? ` <span class="k-chip k-chip--yellow align-middle">+${lvOf(id)}</span>` : ""}</h3>
      <p class="font-bold text-[#5B6B78]">${kindLabel(id)}・攻擊 ${attackOf(id)}・${maxHeartsOf(id)} 顆愛心${guard ? "" : `・現在有 ${n} 隻`}</p>
      <p class="text-sm font-bold text-[#5B6B78] mt-1">來自：${dexPlace(m)}</p>
      ${sk ? `<div class="gr-note text-left mt-3"><b>招式「${sk.name}」</b><br/>${sk.desc}（每場戰鬥可以用一次）</div>` : ""}
      <button onclick="closeGr()" class="k-btn k-btn--yellow w-full mt-4 py-2.5">關閉</button></div>`);
}

/* =========================================================
   遊戲說明
   ========================================================= */
const HELP_PAGES = () => {
  const R0 = growRates(false), R1 = growRates(true);
  const pct = x => (Math.round(x * 1000) / 10) + "%";
  return [
    { t: "夥伴的成長是什麼？", h: `
      <p>你在〈高第的魔法建築〉和〈校園的魔法探險〉收服的夥伴，都可以在這裡<b>變強</b>：</p>
      <ol class="list-decimal pl-6 mt-2 space-y-1">
        <li><b>夥伴升等</b>：讀一篇文章、連續答對題目，夥伴就升 1 級（最高 +3）。</li>
        <li><b>夥伴融合</b>：把兩隻 +3 的夥伴放在一起，融合成一顆蛋。</li>
        <li><b>孵蛋室</b>：等蛋孵化，就會得到新的夥伴，運氣好還會孵出<b>神獸</b>！</li>
      </ol>
      <p class="mt-2">升等和融合出來的夥伴，回到高第、校園和 PvP 都能出戰。</p>` },
    { t: "① 夥伴升等", h: `
      <p>在「夥伴升等」點一隻夥伴，就會出現一篇閱讀測驗（生活文章或成語故事）。題目都是同一篇文章的題組，要<b>連續答對</b>才算成功：</p>
      <table class="gr-odds w-full mt-2 text-sm font-bold"><tr><th>升等</th><th>連續答對</th><th>攻擊</th></tr>
        <tr><td>+0 → +1</td><td>2 題</td><td>+5%</td></tr><tr><td>+1 → +2</td><td>3 題</td><td>+10%</td></tr><tr><td>+2 → +3</td><td>5 題</td><td>+15%</td></tr></table>
      <ul class="list-disc pl-6 mt-2 space-y-1">
        <li>答錯一題，這次挑戰就結束，可以<b>馬上再挑戰</b>，會換一篇新文章。</li>
        <li>文章要仔細讀！答案都藏在文章裡。</li>
        <li>同一種夥伴共用等級，例如有 2 隻冰羽精，兩隻都是同一個等級。</li>
        <li>等級在高第、校園和 PvP 自訂對戰都有效；PvP 公平競技大家都用 +0，比較公平。</li>
      </ul>` },
    { t: "② 夥伴融合", h: `
      <p>兩隻 <b>+3</b> 的夥伴可以融合成一顆蛋。只有在高第、校園收服的<b>怪獸</b>可以融合（守護精靈、紀念夥伴、融合出來的夥伴不行）。</p>
      <p class="mt-2">融合會得到什麼？</p>
      <table class="gr-odds w-full mt-1 text-sm font-bold"><tr><th>結果</th><th>平常</th><th>用提升器</th></tr>
        <tr><td>這個組合的專屬夥伴</td><td>${pct(R0.pair)}</td><td>${pct(R1.pair)}</td></tr>
        <tr><td>隨機夥伴（15 種之一）</td><td>${pct(R0.rand)}</td><td>${pct(R1.rand)}</td></tr>
        <tr><td>神獸蛋</td><td>${pct(R0.beast)}</td><td>${pct(R1.beast)}</td></tr></table>
      <ul class="list-disc pl-6 mt-2 space-y-1">
        <li>每隻怪獸都有「屬性」：米拉之家、巴特羅之家、奎爾公園、聖家堂、五間教室、特殊角色，一共 10 種。</li>
        <li>不同的屬性組合，會融合出不同的專屬夥伴。<b>配方要自己去發現！</b></li>
        <li>融合後，放進去的兩隻夥伴各少 1 隻，這兩種夥伴的等級回到 +0。</li>
      </ul>` },
    { t: "③ 孵蛋與道具", h: `
      <ul class="list-disc pl-6 space-y-1">
        <li><b>普通蛋</b>：孵化 ${GROW_EGG_MIN.normal} 分鐘，會孵出融合夥伴。</li>
        <li><b>神獸蛋</b>（金色花紋）：孵化 ${GROW_EGG_MIN.beast / 60} 小時，會孵出神獸。</li>
        <li>時間到了，到「孵蛋室」按「孵化！」就能得到新夥伴。</li>
      </ul>
      <p class="mt-3 font-black">道具</p>
      <ul class="list-disc pl-6 space-y-1">
        <li><b>加速器</b>：${GROW_SPEED.price} 金幣，孵化時間縮短 ${GROW_SPEED.min} 分鐘，可以用很多次。</li>
        <li><b>機率提升器</b>：${GROW_BOOST_PRICE} 金幣，融合時勾選，神獸蛋的機率從 ${Math.round(GROW_RATE.beast * 100)}% 變成 ${Math.round(GROW_BOOST_BEAST * 100)}%。每次融合只能用 1 個。</li>
        <li><b>聖誕禮物盒的道具券</b>：孵化完成券（孵蛋室的蛋馬上孵好）、夥伴直升券（點夥伴，不用答題直接 +1）、神獸蛋 55% 券（融合時勾選，不能和提升器一起用）。</li>
      </ul>` },
    { t: "④ 新夥伴有多強？", h: `
      <table class="gr-odds w-full text-sm font-bold"><tr><th>種類</th><th>攻擊</th><th>愛心</th><th>倒下時</th></tr>
        <tr><td>融合夥伴</td><td>${GROW_ATK.fuse}</td><td>${GROW_HEARTS} 顆</td><td>消失（可以再融合）</td></tr>
        <tr><td>神獸</td><td>${GROW_ATK.beast}</td><td>${GROW_HEARTS} 顆</td><td>休息 ${GROW_REST_HOURS} 小時</td></tr></table>
      <ul class="list-disc pl-6 mt-2 space-y-1">
        <li>每隻融合夥伴和神獸都有自己的招式，神獸的招式特別厲害。</li>
        <li>新夥伴也可以升等到 +3，變得更強。</li>
        <li><b>神獸星等</b>：重複得到同一隻神獸，牠的星等 +1（✦1、✦2…），每 1 星攻擊 +${GROW_STAR_ATK}，沒有上限。星等和升等（+1～+3）是分開算的。PvP 公平競技不算等級和星等。</li>
        <li>「融合圖鑑」會記錄你得到過的夥伴，收集看看吧！</li>
      </ul>` }
  ];
};
let helpPage = 0, helpFirst = false;
function openHelp(i = 0, first = false) { helpPage = i; helpFirst = first; renderHelp(); }
function renderHelp() {
  const P = HELP_PAGES(), p = P[helpPage], last = helpPage === P.length - 1;
  openGr(`<div class="flex items-center justify-between gap-2">
      <h3 class="k-display text-2xl">${p.t}</h3><span class="k-chip">${helpPage + 1} / ${P.length}</span></div>
    <div class="font-bold text-[#33424E] mt-3 leading-relaxed">${p.h}</div>
    <div class="grid grid-cols-2 gap-2 mt-5">
      <button onclick="helpStep(-1)" class="k-btn bg-white py-2.5" ${helpPage ? "" : "disabled style='opacity:.4'"}>上一頁</button>
      <button onclick="helpStep(1)" class="k-btn k-btn--yellow py-2.5">${last ? "開始玩！" : "下一頁"}</button>
    </div>`, helpFirst);
}
async function helpStep(d) {
  const n = HELP_PAGES().length;
  if (helpPage + d >= n) {
    closeGr();
    if (!GR.helpSeen) { GR.helpSeen = true; try { await save(["grow"]); } catch (e) {} }
    return;
  }
  helpPage = Math.max(0, helpPage + d);
  renderHelp();
}
