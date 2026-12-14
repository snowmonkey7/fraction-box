/* =========================================================
   聖誕祝福樹：用 canvas 畫的 3D 低多邊形聖誕樹（不用外部 3D 函式庫）
   - 學生：拖曳轉動、點卡片看祝福
   - 老師（tree.html?edit=1，從教師端進來）：點樹掛新卡片，點卡片修改／移動／刪除
   卡片位置 = 高度 h ＋ 繞樹的角度 a（不管樹怎麼轉，卡片都掛在同一根樹枝上）
   ========================================================= */
const $ = id => document.getElementById(id);
let STU = null, TID = "", EDIT = false, CARDS = {}, MOVING = null;
let canvas, ctx, W = 0, H = 0, DPR = 1;
let theta = 0.35, vel = 0, lastUser = 0, tPrev = 0, running = true;
const PITCH = -0.2;                 // 稍微從上往下看
const D = 6.4, YC = 1.5;            // 相機距離、畫面中心的高度
let SC = 100, CX = 0, CY = 0;

const CARD_COLORS = [
  { k: "red", name: "紅", bg: "#E0453A", edge: "#8E1F18", ink: "#fff" },
  { k: "gold", name: "金", bg: "#F6C343", edge: "#9A6B05", ink: "#5A3A00" },
  { k: "white", name: "白", bg: "#FFFDF5", edge: "#8C8270", ink: "#7A2E2E" },
  { k: "blue", name: "藍", bg: "#4A90E2", edge: "#1D4E8C", ink: "#fff" },
  { k: "pink", name: "粉紅", bg: "#F59AC0", edge: "#A13D6B", ink: "#fff" },
  { k: "mint", name: "薄荷", bg: "#7FD3A7", edge: "#2E7D55", ink: "#14402A" }
];
const colorOf = k => CARD_COLORS.find(c => c.k === k) || CARD_COLORS[0];

/* ---------------- 樹的形狀 ---------------- */
const TIERS = [   // 下緣高度、頂端高度、下緣半徑、顏色
  { yb: 0.42, yt: 1.6, r: 1.18, c: [38, 128, 70] },
  { yb: 0.98, yt: 2.1, r: 0.94, c: [44, 140, 78] },
  { yb: 1.52, yt: 2.55, r: 0.7, c: [50, 150, 84] },
  { yb: 2.02, yt: 3.0, r: 0.46, c: [58, 162, 92] }
];
const H_MIN = 0.5, H_MAX = 2.78;
// 某個高度的樹外緣半徑（取蓋住這個高度的每一層中最寬的）
function radiusAt(h) {
  let r = 0;
  TIERS.forEach(t => { if (h >= t.yb && h <= t.yt) r = Math.max(r, t.r * (t.yt - h) / (t.yt - t.yb)); });
  return r;
}
// 固定的亂數（每次打開裝飾都在同一個位置）
let seed = 20261225;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const FACES = [];   // { pts:[[x,y,z]...], col:[r,g,b], kind }
(function buildTree() {
  TIERS.forEach((t, ti) => {
    const N = 18, apex = [0, t.yt, 0];
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const rr = t.r * (i % 2 ? 0.84 : 1);
      const yy = t.yb + (i % 2 ? 0.07 : 0);
      ring.push([rr * Math.sin(a), yy, rr * Math.cos(a)]);
    }
    for (let i = 0; i < N; i++) {
      const b = ring[i], c = ring[(i + 1) % N];
      FACES.push({ pts: [apex, b, c], col: t.c, kind: "tree" });
      // 往內收的下襬，讓每一層看起來有厚度
      const inner = [0, t.yb + 0.16, 0];
      FACES.push({ pts: [b, inner, c], col: t.c.map(v => v * 0.62), kind: "tree", under: true });
    }
  });
  // 樹幹
  const N = 10, r = 0.17;
  for (let i = 0; i < N; i++) {
    const a1 = i / N * Math.PI * 2, a2 = (i + 1) / N * Math.PI * 2;
    FACES.push({ pts: [[r * Math.sin(a1), 0, r * Math.cos(a1)], [r * Math.sin(a2), 0, r * Math.cos(a2)], [r * Math.sin(a2), 0.5, r * Math.cos(a2)], [r * Math.sin(a1), 0.5, r * Math.cos(a1)]], col: [122, 78, 44], kind: "trunk" });
  }
  // 禮物盒
  [[0.95, 0.55, 0.32, [224, 69, 58]], [-0.9, 0.7, 0.26, [74, 144, 226]], [0.15, 1.15, 0.28, [246, 195, 67]], [-0.35, -1.05, 0.24, [127, 211, 167]], [1.05, -0.5, 0.22, [245, 154, 192]]].forEach(([x, z, s, col]) => {
    const h = s * 1.05, p = (dx, dy, dz) => [x + dx * s, dy * h, z + dz * s];
    const quads = [
      [p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1)], [p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1)],
      [p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1)], [p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1)],
      [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)]
    ];
    quads.forEach((q, k) => FACES.push({ pts: q, col, kind: "gift", ribbon: k === 4 ? "top" : "side" }));
  });
})();
// 每個面的外向法向量（用面的中心相對樹軸判斷朝外）
FACES.forEach(f => {
  const [a, b, c] = f.pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const L = Math.hypot(...n) || 1; n = n.map(x => x / L);
  const cen = f.pts.reduce((s, p) => [s[0] + p[0] / f.pts.length, s[1] + p[1] / f.pts.length, s[2] + p[2] / f.pts.length], [0, 0, 0]);
  f.cen = cen;
  let out;
  if (f.kind === "gift") {
    const box = FACES.filter(g => g.kind === "gift" && g.col === f.col);
    const bc = box.reduce((s, g) => [s[0] + g.pts[0][0], s[1], s[2] + g.pts[0][2]], [0, 0, 0]).map((x, i) => i === 1 ? 0 : x / box.length);
    out = [cen[0] - bc[0], f.ribbon === "top" ? 1 : 0, cen[2] - bc[2]];
  } else if (f.kind === "tree") out = [cen[0], f.under ? -1 : 1, cen[2]];
  else out = [cen[0], 0, cen[2]];
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map(x => -x);
  f.n = n;
});
// 裝飾球與燈串
const BALLS = [], LIGHTS = [];
(function deco() {
  const cols = ["#E0453A", "#F6C343", "#E8EEF5", "#4A90E2", "#F59AC0", "#C7B8F5"];
  for (let i = 0; i < 34; i++) {
    const h = 0.55 + rnd() * 2.2, a = rnd() * Math.PI * 2, r = radiusAt(h) * (0.9 + rnd() * 0.08);
    if (r < 0.12) continue;
    BALLS.push({ h, a, r, col: cols[i % cols.length], s: 0.055 + rnd() * 0.025 });
  }
  for (let h = 0.55; h < 2.85; h += 0.028) {
    const a = h * 9.5, r = radiusAt(h);
    if (r > 0.05) LIGHTS.push({ h, a, r: r * 0.97, k: LIGHTS.length });
  }
})();
const SNOW = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 1.8, v: 0.02 + Math.random() * 0.05, w: Math.random() * 6 }));

/* ---------------- 投影 ---------------- */
let cT = 1, sT = 0;
const cP = Math.cos(PITCH), sP = Math.sin(PITCH);
function proj(p) {
  // 繞 Y 軸轉 theta，再往下看 PITCH
  const x = p[0] * cT + p[2] * sT, z0 = -p[0] * sT + p[2] * cT, y0 = p[1] - YC;
  const y = y0 * cP - z0 * sP, z = y0 * sP + z0 * cP;
  const k = D / (D - z);
  return [CX + x * k * SC, CY - y * k * SC, z, k];
}
function rotN(n) {
  const x = n[0] * cT + n[2] * sT, z0 = -n[0] * sT + n[2] * cT;
  return [x, n[1] * cP - z0 * sP, n[1] * sP + z0 * cP];
}
const surf = (h, a, r) => [r * Math.sin(a), h, r * Math.cos(a)];
const LIGHT = (() => { const v = [-0.45, 0.62, 0.64]; const L = Math.hypot(...v); return v.map(x => x / L); })();

/* ---------------- 卡片的四個角 ---------------- */
function cardGeom(c, t) {
  const r = radiusAt(c.h) + 0.03;
  const sw = Math.sin(t * 1.3 + c.h * 7 + c.a * 3) * 0.06;   // 輕輕搖晃
  const top = surf(c.h, c.a, r);
  const tan = [Math.cos(c.a), 0, -Math.sin(c.a)], out = [Math.sin(c.a), 0, Math.cos(c.a)];
  const w = 0.13, hh = 0.33, drop = 0.04;
  const down = [Math.sin(sw) * tan[0], -Math.cos(sw), Math.sin(sw) * tan[2]];
  const side = [Math.cos(sw) * tan[0], Math.sin(sw), Math.cos(sw) * tan[2]];
  const P = (u, v) => [top[0] + out[0] * 0.05 + side[0] * u + down[0] * (drop + v), top[1] + side[1] * u + down[1] * (drop + v), top[2] + out[2] * 0.05 + side[2] * u + down[2] * (drop + v)];
  return { top, pts: [P(-w, 0), P(w, 0), P(w, hh), P(-w, hh)], n: out, cen: P(0, hh / 2) };
}

/* ---------------- 畫面 ---------------- */
function resize() {
  const wrap = $("treeWrap");
  const w = Math.min(wrap.clientWidth, 760), h = Math.round(Math.min(w * 1.08, window.innerHeight * 0.78));
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR);
  canvas.style.width = w + "px"; canvas.style.height = h + "px";
  W = w; H = h;
  SC = Math.min(h * 0.86 / 3.25, w * 0.78 / 2.6);
  CX = w / 2; CY = h * 0.52;
}
const rgb = (c, k) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`;
let SHOWN = [];   // 這一格畫出來、看得到的卡片（點擊判斷用）
function draw(t) {
  cT = Math.cos(theta); sT = Math.sin(theta);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // 雪地
  const g0 = proj([0, 0, 0]);
  ctx.fillStyle = "rgba(240,246,255,.95)";
  ctx.beginPath(); ctx.ellipse(g0[0], g0[1] + 4, SC * 1.75, SC * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(190,210,235,.6)";
  ctx.beginPath(); ctx.ellipse(g0[0], g0[1] + 4, SC * 0.5, SC * 0.11, 0, 0, Math.PI * 2); ctx.fill();

  const items = [];
  FACES.forEach(f => {
    const n = rotN(f.n);
    if (n[2] <= 0.02) return;   // 背面不畫
    const pp = f.pts.map(proj);
    const z = pp.reduce((s, p) => s + p[2], 0) / pp.length + (f.kind === "gift" ? 0.3 : 0);
    const lit = 0.42 + 0.68 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    items.push({ z, draw: () => {
      ctx.fillStyle = rgb(f.col, lit);
      ctx.beginPath(); pp.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgb(f.col, lit * 0.92); ctx.lineWidth = 0.8; ctx.stroke();
      if (f.kind === "gift") {   // 緞帶
        ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(2, SC * 0.035);
        const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const a1 = m(pp[0], pp[1]), a2 = m(pp[3], pp[2]);
        ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.stroke();
        if (f.ribbon === "top") { const b1 = m(pp[1], pp[2]), b2 = m(pp[0], pp[3]); ctx.beginPath(); ctx.moveTo(b1[0], b1[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); }
      }
    } });
  });
  BALLS.forEach(b => {
    const facing = Math.cos(b.a + theta);
    if (facing < 0.05) return;
    const p = proj(surf(b.h, b.a, b.r));
    const rr = b.s * p[3] * SC;
    items.push({ z: p[2] + 0.05, draw: () => {
      const gr = ctx.createRadialGradient(p[0] - rr * 0.35, p[1] - rr * 0.35, rr * 0.1, p[0], p[1], rr);
      gr.addColorStop(0, "#fff"); gr.addColorStop(0.25, b.col); gr.addColorStop(1, shade(b.col, 0.55));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, Math.PI * 2); ctx.fill();
    } });
  });
  const LC = ["#FFE27A", "#FF8A80", "#8FD3FF", "#B9F6CA", "#FFFFFF"];
  LIGHTS.forEach(l => {
    const facing = Math.cos(l.a + theta);
    if (facing < 0.1) return;
    const p = proj(surf(l.h, l.a, l.r));
    const on = 0.55 + 0.45 * Math.sin(t * 3 + l.k * 1.7);
    items.push({ z: p[2] + 0.02, draw: () => {
      ctx.globalAlpha = 0.35 + 0.65 * on;
      ctx.fillStyle = LC[l.k % LC.length];
      ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.3, SC * 0.014 * p[3]), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    } });
  });
  SHOWN = [];
  const seen = readSet();
  Object.entries(CARDS).forEach(([cid, c]) => {
    const g = cardGeom(c, t);
    const n = rotN(g.n);
    if (n[2] < 0.12) return;
    const pp = g.pts.map(proj), tp = proj(g.top), cp = proj(g.cen);
    const col = colorOf(c.c), z = cp[2] + 0.12;
    const moving = MOVING === cid;
    SHOWN.push({ cid, pp, z });
    items.push({ z, draw: () => {
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(tp[0], tp[1]); ctx.lineTo((pp[0][0] + pp[1][0]) / 2, (pp[0][1] + pp[1][1]) / 2); ctx.stroke();
      ctx.fillStyle = col.bg; ctx.strokeStyle = moving ? "#FFE27A" : col.edge; ctx.lineWidth = moving ? 3 : 1.6;
      ctx.beginPath(); pp.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill(); ctx.stroke();
      const fs = Math.max(9, SC * 0.11 * cp[3] * Math.min(1, n[2] + 0.2));
      ctx.font = `${fs}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = col.ink; ctx.fillText("♥", cp[0], cp[1]);
      if (!EDIT && !seen.has(cid)) {   // 還沒看過：閃一閃
        const tw = 0.5 + 0.5 * Math.sin(t * 5 + c.a * 4);
        ctx.fillStyle = `rgba(255,240,150,${0.5 + 0.5 * tw})`;
        ctx.font = `${fs * 0.9}px sans-serif`; ctx.fillText("✦", pp[1][0], pp[1][1]);
      }
    } });
  });
  items.sort((a, b) => a.z - b.z).forEach(it => it.draw());
  // 頂端的星星
  const sp = proj([0, 3.1, 0]), R = SC * 0.17 * sp[3];
  ctx.save();
  ctx.shadowColor = "rgba(255,220,90,.95)"; ctx.shadowBlur = 18 + 8 * Math.sin(t * 2);
  ctx.fillStyle = "#FFD23F"; ctx.strokeStyle = "#B7791F"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? R * 0.45 : R, an = -Math.PI / 2 + i * Math.PI / 5 + Math.sin(theta) * 0.15; ctx.lineTo(sp[0] + rr * Math.cos(an), sp[1] + rr * Math.sin(an)); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  // 下雪
  ctx.fillStyle = "rgba(255,255,255,.85)";
  SNOW.forEach(f => { ctx.beginPath(); ctx.arc(f.x * W + Math.sin(t + f.w) * 6, f.y * H, f.s, 0, Math.PI * 2); ctx.fill(); });
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return rgb([(n >> 16) & 255, (n >> 8) & 255, n & 255], k);
}
function loop(ts) {
  const t = ts / 1000, dt = Math.min(0.05, tPrev ? t - tPrev : 0);
  tPrev = t;
  if (!dragging) {
    if (Math.abs(vel) > 0.0005) { theta += vel; vel *= 0.94; }
    else if (performance.now() - lastUser > 2500 && !MOVING) theta += dt * 0.22;
  }
  SNOW.forEach(f => { f.y += f.v * dt * 4; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); } });
  draw(t);
  if (running) requestAnimationFrame(loop);
}

/* ---------------- 操作：拖曳轉動、點擊 ---------------- */
let dragging = false, downX = 0, downY = 0, lastX = 0, moved = 0, wasTap = false;
function setupInput() {
  canvas.addEventListener("pointerdown", e => {
    dragging = true; downX = lastX = e.clientX; downY = e.clientY; moved = 0; vel = 0; lastUser = performance.now();
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", e => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
    theta += dx * 0.011; vel = dx * 0.011; lastUser = performance.now();
  });
  const up = e => {
    if (!dragging) return;
    dragging = false; lastUser = performance.now();
    wasTap = moved < 7;
    if (wasTap) vel = 0;
  };
  canvas.addEventListener("pointerup", up);
  // 用 click 判斷「點一下」：觸控螢幕放開手指後還會補送一個 click，
  // 如果在 pointerup 就打開卡片，那個 click 會落在剛打開的視窗上把它關掉
  canvas.addEventListener("click", e => {
    if (!wasTap) return;
    wasTap = false;
    const r = canvas.getBoundingClientRect();
    onTap(e.clientX - r.left, e.clientY - r.top);
  });
  canvas.addEventListener("pointercancel", () => { dragging = false; });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { running = !document.hidden; if (running) { tPrev = 0; requestAnimationFrame(loop); } });
}
function inPoly(x, y, pp) {
  let c = false;
  for (let i = 0, j = pp.length - 1; i < pp.length; j = i++) {
    if (((pp[i][1] > y) !== (pp[j][1] > y)) && (x < (pp[j][0] - pp[i][0]) * (y - pp[i][1]) / (pp[j][1] - pp[i][1]) + pp[i][0])) c = !c;
  }
  return c;
}
function hitCard(x, y) {
  const hits = SHOWN.filter(s => inPoly(x, y, s.pp)).sort((a, b) => b.z - a.z);
  return hits.length ? hits[0].cid : null;
}
// 點到樹的哪裡：找最靠近點擊位置、而且在正面的樹表面
function hitTree(x, y) {
  let best = null;
  for (let h = H_MIN; h <= H_MAX; h += 0.012) {
    const r = radiusAt(h);
    if (r < 0.06) continue;
    for (let ac = -1.35; ac <= 1.35; ac += 0.025) {
      const a = ac - theta, p = proj(surf(h, a, r));
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < 14 && (!best || d + (best.z - p[2]) * 40 < best.d)) best = { h, a, d, z: p[2] };
    }
  }
  return best;
}
function onTap(x, y) {
  const cid = hitCard(x, y);
  if (EDIT) {
    if (MOVING) {
      const p = hitTree(x, y);
      if (!p) { toast("請點在樹上，卡片會掛到那裡"); return; }
      const c = Object.assign({}, CARDS[MOVING], { h: round3(p.h), a: round3(normA(p.a)) });
      saveCard(MOVING, c, "已移動卡片");
      MOVING = null; $("moveBar").classList.add("hidden");
      return;
    }
    if (cid) { openEdit(cid); return; }
    const p = hitTree(x, y);
    if (p) openEdit(null, { h: round3(p.h), a: round3(normA(p.a)) });
    else toast("點在樹上就能掛一張新卡片");
    return;
  }
  if (cid) openCard(cid);
}
const round3 = v => Math.round(v * 1000) / 1000;
const normA = a => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

/* ---------------- 卡片：看、編輯 ---------------- */
function readSet() {
  if (!STU) return new Set();
  try { return new Set((localStorage.getItem("kz_xmas_read_" + STU.id) || "").split(",").filter(Boolean)); } catch (e) { return new Set(); }
}
function markRead(cid) {
  if (!STU) return;
  const s = readSet(); s.add(cid);
  try { localStorage.setItem("kz_xmas_read_" + STU.id, [...s].join(",")); } catch (e) {}
  renderCount();
}
function renderCount() {
  const n = Object.keys(CARDS).length;
  if (EDIT) { $("treeCount").textContent = `樹上有 ${n} 張卡片`; return; }
  const s = readSet(), read = Object.keys(CARDS).filter(k => s.has(k)).length;
  $("treeCount").textContent = n ? `樹上有 ${n} 張祝福卡片・你看過 ${read} 張` : "老師正在準備卡片，等一下再來看看吧！";
}
function openModal(html) {
  $("modalTreeBody").innerHTML = html;
  $("modalTree").classList.remove("hidden");
}
function closeTreeModal() { $("modalTree").classList.add("hidden"); }
function openCard(cid) {
  const c = CARDS[cid]; if (!c) return;
  const col = colorOf(c.c);
  openModal(`<div class="xm-card" style="--cb:${col.bg};--ce:${col.edge};--ci:${col.ink}">
      <div class="xm-card-top"><span>🎄</span><span>Merry Christmas</span><span>🎁</span></div>
      <div class="xm-card-body">${escapeHtml(c.t || "").replace(/\n/g, "<br/>")}</div>
      ${c.f ? `<p class="xm-card-from">── ${escapeHtml(c.f)}</p>` : ""}
    </div>
    <button type="button" onclick="closeTreeModal()" class="k-btn k-btn--yellow w-full mt-5 py-3 text-lg">收下祝福</button>`);
  markRead(cid);
}
let EDIT_CTX = null;
function openEdit(cid, pos) {
  const c = cid ? CARDS[cid] : { h: pos.h, a: pos.a, c: "red", t: "", f: "" };
  EDIT_CTX = { cid, c: Object.assign({}, c) };
  openModal(`<p class="k-display text-2xl">${cid ? "修改卡片" : "掛一張新卡片"}</p>
    <label class="block font-bold mt-4">祝福內容<textarea id="edText" maxlength="200" rows="5" class="mt-1 w-full border-[3px] border-[#1E2A33] rounded-2xl p-3 font-bold text-base" placeholder="例如：祝大家聖誕快樂！謝謝你們這學期這麼努力。">${escapeHtml(c.t || "")}</textarea></label>
    <p class="text-xs font-bold text-[#5B6B78] text-right"><span id="edLen">${(c.t || "").length}</span> / 200</p>
    <label class="block font-bold mt-2">署名（可以不填）<input id="edFrom" maxlength="20" value="${escapeHtml(c.f || "")}" class="mt-1 w-full border-[3px] border-[#1E2A33] rounded-2xl px-3 py-2 font-bold" placeholder="例如：凱正老師"/></label>
    <p class="font-bold mt-3">卡片顏色</p>
    <div class="flex flex-wrap gap-2 mt-1">${CARD_COLORS.map(k => `<button type="button" data-col="${k.k}" onclick="pickCol('${k.k}')" class="xm-col ${k.k === c.c ? "is-on" : ""}" style="background:${k.bg}" title="${k.name}"></button>`).join("")}</div>
    <div class="grid grid-cols-2 gap-2 mt-5">
      ${cid ? `<button type="button" onclick="startMove()" class="k-btn py-2.5" style="background:#fff">📍 移動位置</button>
      <button type="button" onclick="delCard()" class="k-btn k-btn--tomato py-2.5">🗑️ 刪除</button>` : ""}
      <button type="button" onclick="closeTreeModal()" class="k-btn py-2.5" style="background:#fff">取消</button>
      <button type="button" onclick="submitEdit()" class="k-btn k-btn--yellow py-2.5">${cid ? "儲存" : "掛上去"}</button>
    </div>`);
  $("edText").addEventListener("input", e => { $("edLen").textContent = e.target.value.length; });
  setTimeout(() => $("edText").focus(), 50);
}
function pickCol(k) {
  EDIT_CTX.c.c = k;
  document.querySelectorAll(".xm-col").forEach(b => b.classList.toggle("is-on", b.dataset.col === k));
}
async function submitEdit() {
  const t = $("edText").value.trim();
  if (!t) { toast("請先寫祝福內容"); return; }
  const c = Object.assign(EDIT_CTX.c, { t, f: $("edFrom").value.trim(), ts: Date.now() });
  const cid = EDIT_CTX.cid || ("c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
  closeTreeModal();
  await saveCard(cid, c, EDIT_CTX.cid ? "已儲存" : "掛上去了！");
}
async function saveCard(cid, c, okMsg) {
  try {
    await xmasSaveCard(TID, cid, { h: c.h, a: c.a, c: c.c, t: c.t, f: c.f || "", ts: c.ts || Date.now() });
    CARDS[cid] = c;
    renderCount(); toast(okMsg);
  } catch (e) { reportError("儲存卡片", e); }
}
function startMove() {
  MOVING = EDIT_CTX.cid;
  closeTreeModal();
  $("moveBar").classList.remove("hidden");
}
function cancelMove() { MOVING = null; $("moveBar").classList.add("hidden"); }
async function delCard() {
  const cid = EDIT_CTX.cid;
  if (!cid || !confirm("確定要把這張卡片拿下來嗎？")) return;
  try {
    await xmasDeleteCard(TID, cid);
    delete CARDS[cid];
    closeTreeModal(); renderCount(); toast("已拿下卡片");
  } catch (e) { reportError("刪除卡片", e); }
}
let toastTimer = null;
function toast(msg) {
  const el = $("treeToast");
  el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add("hidden"), 2200);
}

/* ---------------- 開始 ---------------- */
window.onPageReady = async () => {
  const wantEdit = /[?&]edit=1/.test(location.search);
  if (wantEdit) {
    let tid = "";
    try { tid = sessionStorage.getItem("kz_teacher_id") || ""; } catch (e) {}
    if (!tid || !SITE.teachers.some(t => t.id === tid)) {
      $("viewLoading").innerHTML = `請先從<a class="underline" href="teacher.html">教師管理端</a>登入，再按「編輯聖誕樹的卡片」。`;
      return;
    }
    TID = tid; EDIT = true;
    $("btnBack").onclick = () => { location.href = "teacher.html"; };
    $("btnBack").textContent = "回教師管理端";
    $("btnLogout").classList.add("hidden");
    $("editHint").classList.remove("hidden");
    $("stuHint").classList.add("hidden");
  } else {
    STU = await loadSessionStudentOrRedirect();
    if (!STU) return;
    const t = teacherOfStudent(STU.id);
    TID = t ? t.id : "";
    $("trStuId").textContent = STU.id;
    $("trStuName").textContent = STU.name || "";
    $("stuTag").classList.remove("hidden");
    mountAvatar(STU);
  }
  try { CARDS = (await xmasLoad(TID)).cards || {}; } catch (e) { reportError("讀取卡片", e); CARDS = {}; }
  $("viewLoading").classList.add("hidden");
  $("viewTree").classList.remove("hidden");
  canvas = $("treeCanvas"); ctx = canvas.getContext("2d");
  resize(); setupInput(); renderCount();
  requestAnimationFrame(loop);
};
