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
// 畫的順序（避免穿模）：後面的禮物 → 樹幹 → 樹的每一層「由下往上」→ 裝飾／卡片／前面的禮物（依遠近）
const TIERS = [   // 下緣高度、頂端高度、下緣半徑、顏色
  { yb: 0.42, yt: 1.6, r: 1.18, c: [34, 120, 66] },
  { yb: 0.98, yt: 2.1, r: 0.94, c: [40, 134, 74] },
  { yb: 1.52, yt: 2.55, r: 0.7, c: [47, 146, 82] },
  { yb: 2.02, yt: 3.0, r: 0.46, c: [55, 158, 90] }
];
const H_MIN = 0.5, H_MAX = 2.78;
// 某個高度的樹外緣半徑（取蓋住這個高度的每一層中最寬的）
function radiusAt(h) {
  let r = 0;
  TIERS.forEach(t => { if (h >= t.yb && h <= t.yt) r = Math.max(r, t.r * (t.yt - h) / (t.yt - t.yb)); });
  return r;
}
// 一段高度範圍內最寬的地方（卡片往下垂的整段都要在樹的外面）
function radiusSpan(h1, h2) {
  let r = 0;
  for (let h = Math.max(0, h1); h <= h2 + 1e-9; h += 0.02) r = Math.max(r, radiusAt(h));
  return Math.max(r, radiusAt(h2));
}
// 固定的亂數（每次打開裝飾都在同一個位置）
let seed = 20261225;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function faceNormal(pts, outHint) {
  const [a, b, c] = pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const L = Math.hypot(...n) || 1; n = n.map(x => x / L);
  if (n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2] < 0) n = n.map(x => -x);
  return n;
}
const TIER_FACES = [], TRUNK = [], GIFTS = [];
(function buildTree() {
  TIERS.forEach(t => {
    const N = 24, apex = [0, t.yt, 0], faces = [];
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const rr = t.r * (i % 2 ? 0.86 : 1);
      const yy = t.yb + (i % 2 ? 0.06 : 0);
      ring.push([rr * Math.sin(a), yy, rr * Math.cos(a)]);
    }
    for (let i = 0; i < N; i++) {
      const b = ring[i], c = ring[(i + 1) % N];
      const mid = [(b[0] + c[0]) / 2, 0, (b[2] + c[2]) / 2];
      const n = faceNormal([apex, b, c], [mid[0], 1, mid[2]]);
      // 下襬內側（從下面看得到的一圈）
      const inner = [0, t.yb + 0.18, 0];
      faces.push({ pts: [b, c, inner], n: faceNormal([b, c, inner], [mid[0], -1, mid[2]]), col: t.c.map(v => v * 0.72), under: true });
      // 綠色的枝葉＋下緣一圈積雪
      const m1 = lerp3(apex, b, 0.86), m2 = lerp3(apex, c, 0.86);
      faces.push({ pts: [apex, m1, m2], n, col: t.c });
      faces.push({ pts: [m1, b, c, m2], n, col: [222, 236, 246], snow: true });
    }
    TIER_FACES.push(faces);
  });
  // 樹幹
  const N = 12, r = 0.17;
  for (let i = 0; i < N; i++) {
    const a1 = i / N * Math.PI * 2, a2 = (i + 1) / N * Math.PI * 2, am = (a1 + a2) / 2;
    const pts = [[r * Math.sin(a1), 0, r * Math.cos(a1)], [r * Math.sin(a2), 0, r * Math.cos(a2)], [r * Math.sin(a2), 0.5, r * Math.cos(a2)], [r * Math.sin(a1), 0.5, r * Math.cos(a1)]];
    TRUNK.push({ pts, n: [Math.sin(am), 0, Math.cos(am)], col: [122, 78, 44] });
  }
  // 禮物盒：放在最下層樹枝外面，不會跟樹重疊
  [[1.4, 0.35, 0.26, [224, 69, 58]], [-1.3, 0.65, 0.22, [74, 144, 226]], [0.2, 1.42, 0.24, [246, 195, 67]], [-0.55, -1.32, 0.2, [127, 211, 167]], [1.25, -0.75, 0.19, [245, 154, 192]]]
    .forEach(([x, z, s, col]) => {
      const h = s * 1.1, p = (dx, dy, dz) => [x + dx * s, dy * h, z + dz * s];
      const faces = [
        { pts: [p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1)], n: [0, 0, 1] },
        { pts: [p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1)], n: [0, 0, -1] },
        { pts: [p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1)], n: [1, 0, 0] },
        { pts: [p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1)], n: [-1, 0, 0] },
        { pts: [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)], n: [0, 1, 0], top: true }
      ];
      GIFTS.push({ c: [x, h / 2, z], top: [x, h, z], faces, col, s });
    });
})();
// 裝飾球與燈串（都放在樹的外緣，不會陷進樹裡）
const BALLS = [], LIGHTS = [];
(function deco() {
  const cols = ["#E0453A", "#F6C343", "#E8EEF5", "#4A90E2", "#F59AC0", "#C7B8F5"];
  for (let i = 0; i < 40; i++) {
    const h = 0.55 + rnd() * 2.2, a = rnd() * Math.PI * 2, s = 0.05 + rnd() * 0.025;
    const r = radiusAt(h);
    if (r < 0.14) continue;
    BALLS.push({ h, a, r: r + s * 0.55, col: cols[i % cols.length], s });
  }
  for (let h = 0.55; h < 2.85; h += 0.026) {
    const a = h * 9.5, r = radiusAt(h);
    if (r > 0.05) LIGHTS.push({ h, a, r: r + 0.01, k: LIGHTS.length });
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
const facingOf = a => Math.cos(a + theta);   // 1 = 正對我們，0 = 在側邊，負的 = 在背面

/* ---------------- 卡片：一律正面朝向畫面，掛在樹的外緣 ---------------- */
const CARD_W = 0.26, CARD_H = 0.33, CARD_DROP = 0.07;
function cardPlace(c) {
  if (!c._pl || c._pl.h !== c.h) {
    const rTop = radiusAt(c.h);
    const rOut = radiusSpan(c.h - CARD_DROP - CARD_H, c.h) + 0.09;   // 整張卡片的高度範圍都在樹外面
    c._pl = { h: c.h, rTop, rOut };
  }
  return c._pl;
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
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return rgb([(n >> 16) & 255, (n >> 8) & 255, n & 255], k);
}
const litOf = n => 0.45 + 0.65 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
function poly(pp) { ctx.beginPath(); pp.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); }
// 一組凸形物體（樹的一層、樹幹、禮物盒）：只畫朝向我們的面，再依遠近排序
function drawFaces(faces, opts = {}) {
  const vis = [];
  faces.forEach(f => {
    const n = rotN(f.n);
    if (n[2] <= 0.01) return;
    const pp = f.pts.map(proj);
    vis.push({ f, n, pp, z: pp.reduce((s, p) => s + p[2], 0) / pp.length + (f.under ? -5 : 0) });
  });
  vis.sort((a, b) => a.z - b.z).forEach(({ f, n, pp }) => {
    const lit = litOf(n) * (opts.dim || 1);
    ctx.fillStyle = rgb(f.col, f.snow ? 0.78 + 0.25 * lit : lit);
    poly(pp); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();   // 補滿相鄰面之間的細縫
  });
}
function drawGift(g) {
  drawFaces(g.faces.map(f => Object.assign({ col: g.col }, f)));
  const vis = g.faces.filter(f => rotN(f.n)[2] > 0.01);
  ctx.strokeStyle = "rgba(255,255,255,.92)"; ctx.lineWidth = Math.max(2, SC * 0.028);
  vis.forEach(f => {   // 緞帶
    const pp = f.pts.map(proj), m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const a1 = m(pp[0], pp[1]), a2 = m(pp[3], pp[2]);
    ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.stroke();
    if (f.top) { const b1 = m(pp[1], pp[2]), b2 = m(pp[0], pp[3]); ctx.beginPath(); ctx.moveTo(b1[0], b1[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); }
  });
  // 蝴蝶結
  const tp = proj(g.top), bw = g.s * SC * tp[3] * 0.55;
  const gold = g.col[0] > 240 && g.col[1] > 180;
  ctx.fillStyle = gold ? "#E0453A" : "#FFD23F"; ctx.strokeStyle = gold ? "#8E1F18" : "#9A6B05"; ctx.lineWidth = 1;
  [-1, 1].forEach(sd => { ctx.beginPath(); ctx.ellipse(tp[0] + sd * bw * 0.55, tp[1] - bw * 0.25, bw * 0.55, bw * 0.32, sd * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
  ctx.beginPath(); ctx.arc(tp[0], tp[1] - bw * 0.2, bw * 0.2, 0, Math.PI * 2); ctx.fill();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
let SHOWN = [];   // 這一格畫出來、看得到的卡片（點擊判斷用）
function draw(t) {
  cT = Math.cos(theta); sT = Math.sin(theta);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // 雪地與樹下的影子
  const g0 = proj([0, 0, 0]);
  ctx.fillStyle = "rgba(240,246,255,.96)";
  ctx.beginPath(); ctx.ellipse(g0[0], g0[1] + 4, SC * 1.85, SC * 0.44, 0, 0, Math.PI * 2); ctx.fill();
  const sh = ctx.createRadialGradient(g0[0], g0[1] + 4, 0, g0[0], g0[1] + 4, SC * 1.2);
  sh.addColorStop(0, "rgba(90,120,160,.45)"); sh.addColorStop(1, "rgba(90,120,160,0)");
  ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(g0[0], g0[1] + 4, SC * 1.2, SC * 0.3, 0, 0, Math.PI * 2); ctx.fill();

  // 1. 在樹後面的禮物
  const giftsZ = GIFTS.map(g => ({ g, z: proj(g.c)[2] }));
  giftsZ.filter(x => x.z < 0).sort((a, b) => a.z - b.z).forEach(x => drawGift(x.g));
  // 2. 樹幹、3. 樹的每一層（由下往上，上層一定蓋住下層）
  drawFaces(TRUNK);
  TIER_FACES.forEach(f => drawFaces(f));

  // 4. 裝飾、卡片、前面的禮物：都在樹的外面，依遠近排序
  const items = [];
  BALLS.forEach(b => {
    const fc = facingOf(b.a);
    if (fc < 0.08) return;
    const p = proj(surf(b.h, b.a, b.r)), rr = b.s * p[3] * SC, al = Math.min(1, (fc - 0.08) / 0.2);
    items.push({ z: p[2], draw: () => {
      ctx.globalAlpha = al;
      const gr = ctx.createRadialGradient(p[0] - rr * 0.35, p[1] - rr * 0.35, rr * 0.1, p[0], p[1], rr);
      gr.addColorStop(0, "#fff"); gr.addColorStop(0.25, b.col); gr.addColorStop(1, shade(b.col, 0.55));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#C9A227"; ctx.fillRect(p[0] - rr * 0.25, p[1] - rr * 1.12, rr * 0.5, rr * 0.25);   // 掛勾
      ctx.globalAlpha = 1;
    } });
  });
  const LC = ["#FFE27A", "#FF8A80", "#8FD3FF", "#B9F6CA", "#FFFFFF"];
  LIGHTS.forEach(l => {
    const fc = facingOf(l.a);
    if (fc < 0.12) return;
    const p = proj(surf(l.h, l.a, l.r));
    const on = 0.55 + 0.45 * Math.sin(t * 3 + l.k * 1.7);
    items.push({ z: p[2] - 0.001, draw: () => {
      const r0 = Math.max(1.3, SC * 0.014 * p[3]);
      ctx.globalAlpha = Math.min(1, (fc - 0.12) / 0.2) * (0.35 + 0.65 * on);
      ctx.fillStyle = LC[l.k % LC.length];
      ctx.beginPath(); ctx.arc(p[0], p[1], r0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(p[0], p[1], r0 * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    } });
  });
  SHOWN = [];
  const seen = readSet();
  Object.entries(CARDS).forEach(([cid, c]) => {
    const fc = facingOf(c.a);
    if (fc < 0.1) return;   // 在側邊或背面：被樹擋住，不畫
    const pl = cardPlace(c);
    const hook = proj(surf(c.h, c.a, pl.rOut));
    const k = hook[3], w = CARD_W * k * SC, h = CARD_H * k * SC, drop = CARD_DROP * k * SC;
    const sw = Math.sin(t * 1.3 + c.h * 7 + c.a * 3) * 0.07;    // 輕輕搖晃
    const al = Math.min(1, (fc - 0.1) / 0.22);
    const col = colorOf(c.c), moving = MOVING === cid, unread = !EDIT && !seen.has(cid);
    // 點擊範圍：卡片旋轉後的四個角
    const cs = Math.cos(sw), sn = Math.sin(sw);
    const R2 = (x, y) => [hook[0] + x * cs - y * sn, hook[1] + x * sn + y * cs];
    const pp = [R2(-w / 2, drop), R2(w / 2, drop), R2(w / 2, drop + h), R2(-w / 2, drop + h)];
    if (al > 0.5) SHOWN.push({ cid, pp, z: hook[2] });
    items.push({ z: hook[2] + 0.02, draw: () => {
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(hook[0], hook[1]); ctx.rotate(sw);
      // 掛繩＋金色小夾子
      ctx.strokeStyle = "rgba(255,240,200,.95)"; ctx.lineWidth = Math.max(1, k * 1.3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, drop + h * 0.1); ctx.stroke();
      ctx.fillStyle = "#F6C343"; ctx.strokeStyle = "#9A6B05"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(1.8, w * 0.07), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const x0 = -w / 2, y0 = drop, rr = Math.min(w, h) * 0.14;
      // 影子
      ctx.fillStyle = "rgba(10,25,45,.28)"; roundRect(x0 + w * 0.07, y0 + h * 0.06, w, h, rr); ctx.fill();
      // 卡片本體
      ctx.fillStyle = col.bg; roundRect(x0, y0, w, h, rr); ctx.fill();
      ctx.lineWidth = moving ? 3 : Math.max(1.2, k * 1.6); ctx.strokeStyle = moving ? "#FFE27A" : col.edge; ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = Math.max(1, k * 1.1);
      roundRect(x0 + w * 0.12, y0 + h * 0.1, w * 0.76, h * 0.8, rr * 0.6); ctx.stroke();
      // 穿繩的小洞
      ctx.fillStyle = col.edge; ctx.beginPath(); ctx.arc(0, y0 + h * 0.1, Math.max(1.2, w * 0.05), 0, Math.PI * 2); ctx.fill();
      // 愛心
      const fs = Math.max(9, h * 0.42);
      ctx.font = `${fs}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = col.ink; ctx.fillText("♥", 0, y0 + h * 0.56);
      if (unread) {   // 還沒看過：右上角閃一閃
        const tw = 0.5 + 0.5 * Math.sin(t * 5 + c.a * 4);
        ctx.fillStyle = `rgba(255,236,130,${0.55 + 0.45 * tw})`;
        ctx.font = `${fs * 0.75}px sans-serif`; ctx.fillText("✦", w * 0.5, y0 + h * 0.08);
      }
      ctx.restore();
    } });
  });
  giftsZ.filter(x => x.z >= 0).forEach(x => items.push({ z: x.z + 0.3, draw: () => drawGift(x.g) }));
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
