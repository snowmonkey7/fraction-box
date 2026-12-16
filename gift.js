/* =========================================================
   聖誕禮物盒（12/15～1/3，跟著每週任務）
   - 每位同學每週有 20 個禮物盒，內容每週一 00:00 重新隨機擺放（每個人的位置都不一樣）
   - 每完成 1 項每週任務，就能開 1 個盒子（完成時畫面會直接跳出來）
   - 開過的盒子這週不能再開；開到「再開一次」可以馬上多開一個
   資料存在學生資料的 gift 欄位（只有這個檔案會寫）：
     w 週代號、lay 20 個盒子的內容、op 開過的盒子、ex 這週「再開一次」的次數、carry 上週沒開完的次數
     inv 累計得到的東西（各遊戲自己記用掉多少，所以不會互相蓋掉）
   金幣直接加在 coins（用 increment，不會蓋掉其他遊戲）
   ========================================================= */
const GIFT_PRIZES = {
  b4:    { n: 1, name: "四大神獸蛋", icon: "🐉", big: true, desc: "已經放進〈夥伴的成長〉的孵蛋室，3 小時後會孵出青龍、白虎、朱雀、玄武其中一隻！" },
  b12:   { n: 1, name: "十二星座神獸蛋", icon: "✨", big: true, desc: "已經放進〈夥伴的成長〉的孵蛋室，3 小時後會孵出十二星座神獸其中一隻！" },
  sp:    { n: 1, name: "特殊角色四選一", icon: "🎫", big: true, desc: "從 4 隻特殊角色裡挑 1 隻帶回家！" },
  skin:  { n: 2, name: "聖誕造型六選一", icon: "🎄", big: true, desc: "從 6 套聖誕造型裡挑 1 套！" },
  c500:  { n: 3, name: "500 金幣", icon: "💰", coins: 500, desc: "已經放進你的錢包。" },
  c200:  { n: 2, name: "200 金幣", icon: "💰", coins: 200, desc: "已經放進你的錢包。" },
  c100:  { n: 2, name: "100 金幣", icon: "💰", coins: 100, desc: "已經放進你的錢包。" },
  inc:   { n: 1, name: "傳說薰香 ×3", icon: "🪔", desc: "在高第或校園探索時使用，一定會遇到傳說怪獸！" },
  bag:   { n: 1, name: "高級書包 ×10", icon: "🎒", desc: "捕捉怪獸時用，比較容易收服！" },
  b55:   { n: 1, name: "神獸蛋 55% 券", icon: "🍀", desc: "到〈夥伴的成長〉融合時勾選使用，神獸蛋的機率變成 55%！（不能和機率提升器一起用）" },
  hatch: { n: 2, name: "孵化完成券", icon: "⏰", desc: "到〈夥伴的成長〉的孵蛋室，任選一顆蛋馬上孵好（神獸蛋也可以）！" },
  up:    { n: 2, name: "夥伴直升券", icon: "⬆️", desc: "到〈夥伴的成長〉點一隻夥伴，不用答題直接 +1（最高 +3）！" },
  re:    { n: 1, name: "再開一次", icon: "🔁", desc: "馬上再選一個盒子打開！" }
};
const GIFT_BOXES = 20;
const GIFT_B4 = ["sh01", "sh02", "sh03", "sh04"];
const GIFT_B12 = ["sh05", "sh06", "sh07", "sh08", "sh09", "sh10", "sh11", "sh12", "sh13", "sh14", "sh15", "sh16"];
const GIFT_BEAST_NAME = { sh01: "青龍", sh02: "白虎", sh03: "朱雀", sh04: "玄武", sh05: "牡羊座", sh06: "金牛座", sh07: "雙子座", sh08: "巨蟹座",
  sh09: "獅子座", sh10: "處女座", sh11: "天秤座", sh12: "天蠍座", sh13: "射手座", sh14: "摩羯座", sh15: "水瓶座", sh16: "雙魚座" };
const GIFT_SP = [
  { id: "wc36", name: "天線爆米花" }, { id: "wc37", name: "大耳方方" }, { id: "wc38", name: "冰角幽靈" }, { id: "wc39", name: "紫色漩渦" }
];
const GIFT_SKINS = [
  { id: "gc7", name: "面具大盜", from: "校園・e化教室" }, { id: "gc10", name: "轉世的小明", from: "校園・音樂教室" },
  { id: "g5", name: "薑餅屋", from: "高第・奎爾公園" }, { id: "gc13", name: "全能小子", from: "校園・創客基地" },
  { id: "gc5", name: "中科小天使", from: "校園・STEAM LAB" }, { id: "gHero", name: "高第", from: "紀念夥伴" }
];
const GIFT_EGG_MIN = 180;   // 神獸蛋孵化 3 小時

function giftDeck() {
  const d = [];
  Object.keys(GIFT_PRIZES).forEach(k => { for (let i = 0; i < GIFT_PRIZES[k].n; i++) d.push(k); });
  return d;
}
function giftShuffle(a, rnd = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function giftNorm(raw) {
  const g = (raw && typeof raw === "object") ? JSON.parse(JSON.stringify(raw)) : {};
  g.w = typeof g.w === "string" ? g.w : "";
  if (!Array.isArray(g.lay)) g.lay = [];
  if (!g.op || typeof g.op !== "object" || Array.isArray(g.op)) g.op = {};
  g.ex = Math.max(0, Number(g.ex) || 0);
  g.carry = Math.max(0, Number(g.carry) || 0);
  const inv = (g.inv && typeof g.inv === "object") ? g.inv : {};
  ["inc", "bag", "b55", "hatch", "up"].forEach(k => { inv[k] = Math.max(0, Number(inv[k]) || 0); });
  ["eggs", "sp", "skin", "pend"].forEach(k => { if (!Array.isArray(inv[k])) inv[k] = []; });
  g.inv = inv;
  if (!Array.isArray(g.log)) g.log = [];
  return g;
}
const giftOpened = g => Object.keys(g.op || {}).length;
// 某一週完成的任務數（＝可以開的盒子數）
function giftTicketsOf(wq, w) { return Number(questTickets(wq)[w]) || 0; }
// 還沒用掉的開盒機會（不管盒子剩幾個）
function giftLeftRaw(g, wq) {
  if (!g.w) return 0;
  return Math.max(0, g.carry + giftTicketsOf(wq, g.w) + g.ex - giftOpened(g));
}
// 還能開幾個盒子
function giftAvail(g, wq) { return Math.min(giftLeftRaw(g, wq), GIFT_BOXES - giftOpened(g)); }
// 換週：上週沒開完的次數留著，盒子重新擺放
function giftFresh(raw, wq, t = Date.now()) {
  const g = giftNorm(raw);
  if (!questActive(t)) return g;
  const w = questWeekKey(t);
  if (g.w === w && g.lay.length === GIFT_BOXES) return g;
  g.carry = g.w ? giftLeftRaw(g, wq) : 0;
  g.w = w;
  g.lay = giftShuffle(giftDeck());
  g.op = {};
  g.ex = 0;
  return g;
}

// 開一個盒子（交易：讀最新的再寫，兩個分頁同時開也不會出錯）
async function giftOpenBox(stu, idx) {
  idx = Number(idx);
  if (!(idx >= 0 && idx < GIFT_BOXES)) throw new Error("盒子編號不對");
  const apply = (doc) => {
    if (typeof sessKicked === "function" && sessKicked(stu.id, doc)) return { err: "kicked" };
    const g = giftFresh(doc.gift, doc.wq);
    if (!g.w) return { err: "活動還沒開始喔！" };
    if (g.op[idx]) return { err: "這個盒子已經開過了，請選別的盒子。" };
    if (giftAvail(g, doc.wq) <= 0) return { err: "現在沒有開禮物的機會了。完成每週任務就能再開！" };
    const code = g.lay[idx];
    const P = GIFT_PRIZES[code];
    if (!P) return { err: "盒子壞掉了，請重新整理。" };
    g.op[idx] = code;
    const now = Date.now();
    const key = now.toString(36) + Math.random().toString(36).slice(2, 6);
    let coins = 0, extra = null;
    if (P.coins) coins = P.coins;
    else if (code === "b4" || code === "b12") {
      const list = code === "b4" ? GIFT_B4 : GIFT_B12;
      extra = list[Math.floor(Math.random() * list.length)];
      g.inv.eggs.push({ k: key, id: extra, t0: now, g: code });
    }
    else if (code === "inc") g.inv.inc += 3;
    else if (code === "bag") g.inv.bag += 10;
    else if (code === "b55" || code === "hatch" || code === "up") g.inv[code] += 1;
    else if (code === "sp" || code === "skin") g.inv.pend.push({ k: key, t: code });
    else if (code === "re") g.ex += 1;
    g.log.push({ t: now, c: code, w: g.w });
    if (g.log.length > 80) g.log = g.log.slice(-80);
    return { g, coins, code, extra, key };
  };
  let r;
  if (isCloudMode) {
    const ref = db.collection(COLLECTION_NAME).doc(stu.id);
    r = await withTimeout(db.runTransaction(async tx => {
      const doc = await tx.get(ref);
      if (!doc.exists) return { err: "找不到你的資料，請重新登入。" };
      const d = doc.data();
      const res = apply(d);
      if (!res.err) {
        const up = { gift: res.g };
        if (res.coins) up.coins = firebase.firestore.FieldValue.increment(res.coins);
        tx.update(ref, up);
      }
      res.wq = d.wq;
      return res;
    }));
  } else {
    const store = getLocalStore();
    const d = store[stu.id];
    if (!d) throw new Error("找不到帳號");
    r = apply(d);
    if (!r.err) { d.gift = r.g; if (r.coins) d.coins = (Number(d.coins) || 0) + r.coins; saveLocalStore(store); }
    r.wq = d.wq;
  }
  if (r.err === "kicked") { handleGuard("kicked"); return { err: KICKED_MSG }; }
  if (r.err) return r;
  stu.gift = r.g;
  if (r.wq) stu.wq = r.wq;
  if (r.coins) stu.coins = (Number(stu.coins) || 0) + r.coins;
  giftNotify(stu);
  return r;
}

// 選特殊角色或聖誕造型
async function giftChoose(stu, pendKey, id) {
  const apply = (doc) => {
    if (typeof sessKicked === "function" && sessKicked(stu.id, doc)) return { err: "kicked" };
    const g = giftNorm(doc.gift);
    const i = g.inv.pend.findIndex(p => p.k === pendKey);
    if (i < 0) return { err: "這張兌換券已經用過了。" };
    const p = g.inv.pend[i];
    if (p.t === "sp") {
      if (!GIFT_SP.some(x => x.id === id)) return { err: "請選一隻特殊角色。" };
      g.inv.sp.push(id);
    } else {
      if (!GIFT_SKINS.some(x => x.id === id)) return { err: "請選一套造型。" };
      if (g.inv.skin.includes(id)) return { err: "這套造型你已經有了，請選別的。" };
      g.inv.skin.push(id);
    }
    g.inv.pend.splice(i, 1);
    g.log.push({ t: Date.now(), c: p.t + ":" + id, w: g.w });
    if (g.log.length > 80) g.log = g.log.slice(-80);
    return { g };
  };
  let r;
  if (isCloudMode) {
    const ref = db.collection(COLLECTION_NAME).doc(stu.id);
    r = await withTimeout(db.runTransaction(async tx => {
      const doc = await tx.get(ref);
      if (!doc.exists) return { err: "找不到你的資料。" };
      const res = apply(doc.data());
      if (!res.err) tx.update(ref, { gift: res.g });
      return res;
    }));
  } else {
    const store = getLocalStore();
    const d = store[stu.id];
    r = apply(d);
    if (!r.err) { d.gift = r.g; saveLocalStore(store); }
  }
  if (r.err === "kicked") { handleGuard("kicked"); return { err: KICKED_MSG }; }
  if (r.err) return r;
  stu.gift = r.g;
  giftNotify(stu);
  return r;
}

// 通知目前的遊戲頁面：禮物有變化（各頁面自己決定要不要重畫）
function giftNotify(stu) {
  try { window.dispatchEvent(new CustomEvent("giftchange", { detail: stu })); } catch (e) {}
}

/* ---------- 各遊戲把禮物收進自己的資料（記住收過多少，重複呼叫不會多給） ---------- */
// 高第／校園共用的 gaudi 欄位：薰香、高級書包、特殊角色
function giftClaimGaudi(stu) {
  if (!stu || !stu.gift) return false;
  const inv = giftNorm(stu.gift).inv;
  const g = (stu.gaudi && typeof stu.gaudi === "object") ? stu.gaudi : (stu.gaudi = {});
  const gg = Object.assign({ inc: 0, bag: 0, sp: 0 }, g.gg || {});
  let changed = false;
  if (inv.inc > gg.inc) { g.incense = (Number(g.incense) || 0) + (inv.inc - gg.inc); gg.inc = inv.inc; changed = true; }
  if (inv.bag > gg.bag) {
    if (!g.balls || typeof g.balls !== "object") g.balls = { n: 0, s: 0 };
    g.balls.s = (Number(g.balls.s) || 0) + (inv.bag - gg.bag); gg.bag = inv.bag; changed = true;
  }
  if (inv.sp.length > gg.sp) {
    if (!g.caught || typeof g.caught !== "object") g.caught = {};
    if (!g.everCaught || typeof g.everCaught !== "object") g.everCaught = {};
    inv.sp.slice(gg.sp).forEach(id => { g.caught[id] = (Number(g.caught[id]) || 0) + 1; g.everCaught[id] = true; });
    gg.sp = inv.sp.length; changed = true;
  }
  if (changed) g.gg = gg;
  return changed;
}
// 夥伴的成長的 grow 欄位：神獸蛋
function giftClaimGrow(stu) {
  if (!stu || !stu.gift) return false;
  const inv = giftNorm(stu.gift).inv;
  const gr = (stu.grow && typeof stu.grow === "object") ? stu.grow : (stu.grow = {});
  if (!Array.isArray(gr.eggs)) gr.eggs = [];
  const got = Array.isArray(gr.gEggs) ? gr.gEggs.slice() : [];
  let changed = false;
  inv.eggs.forEach(e => {
    if (!e || !e.k || got.includes(e.k)) return;
    gr.eggs.push({ k: e.k, id: e.id, beast: true, t0: e.t0, end: e.t0 + GIFT_EGG_MIN * 60000, from: [], boost: 0, gift: e.g });
    got.push(e.k);
    changed = true;
  });
  if (changed) gr.gEggs = got;
  return changed;
}
// 道具券還剩幾張（得到的 − 在夥伴的成長用掉的）
function giftItemLeft(stu, key) {
  const inv = giftNorm(stu && stu.gift).inv;
  const used = Number(stu && stu.grow && stu.grow.gu && stu.grow.gu[key]) || 0;
  return Math.max(0, (Number(inv[key]) || 0) - used);
}

/* =========================================================
   畫面
   ========================================================= */
const GIFT_LOOKS = [
  { box: "#E2483D", lid: "#C9342A", rib: "#FFD45C", pat: "dot" },
  { box: "#2F9E63", lid: "#237F4E", rib: "#FFFFFF", pat: "stripe" },
  { box: "#3E78D8", lid: "#2E5FB4", rib: "#FFD45C", pat: "star" },
  { box: "#F2B33D", lid: "#D99A23", rib: "#D6336C", pat: "dot" },
  { box: "#8E5CC9", lid: "#7346A8", rib: "#9BE3C0", pat: "stripe" },
  { box: "#FFF7EA", lid: "#F0E2C8", rib: "#2F9E63", pat: "star" }
];
function giftLookOf(stuId, w, i) {
  let h = 7;
  for (const c of String(stuId) + "|" + w + "|" + i) h = (h * 131 + c.charCodeAt(0)) % 100003;
  return GIFT_LOOKS[h % GIFT_LOOKS.length];
}
function giftBoxSvg(L, n) {
  const pat = L.pat === "dot"
    ? `<circle cx="22" cy="58" r="3.2" fill="#fff" opacity=".45"/><circle cx="74" cy="74" r="3.2" fill="#fff" opacity=".45"/><circle cx="30" cy="84" r="2.6" fill="#fff" opacity=".45"/><circle cx="70" cy="52" r="2.6" fill="#fff" opacity=".45"/>`
    : L.pat === "stripe"
      ? `<path d="M14 60l14-14M14 80l30-30M24 92l38-38M44 92l34-34M66 92l12-12" stroke="#fff" stroke-width="4" opacity=".28"/>`
      : `<path d="M26 60l2 5 5 .5-4 3.5 1.2 5-4.2-2.7-4.2 2.7 1.2-5-4-3.5 5-.5z" fill="#fff" opacity=".55"/><path d="M72 76l1.6 4 4 .4-3 2.8 1 4-3.6-2.2-3.6 2.2 1-4-3-2.8 4-.4z" fill="#fff" opacity=".55"/>`;
  return `<svg viewBox="0 0 96 100" class="gb-svg" aria-hidden="true">
    <ellipse cx="48" cy="95" rx="36" ry="4" fill="#000" opacity=".18"/>
    <g class="gb-body"><rect x="12" y="42" width="72" height="50" rx="5" fill="${L.box}" stroke="#1E2A33" stroke-width="3"/>${pat}
      <rect x="42" y="42" width="12" height="50" fill="${L.rib}" stroke="#1E2A33" stroke-width="2.5"/></g>
    <g class="gb-lid"><rect x="7" y="30" width="82" height="15" rx="4" fill="${L.lid}" stroke="#1E2A33" stroke-width="3"/>
      <rect x="41" y="30" width="14" height="15" fill="${L.rib}" stroke="#1E2A33" stroke-width="2.5"/>
      <path d="M48 30c-6-12-22-14-22-5 0 6 12 7 22 5zM48 30c6-12 22-14 22-5 0 6-12 7-22 5z" fill="${L.rib}" stroke="#1E2A33" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="48" cy="29" r="4" fill="${L.rib}" stroke="#1E2A33" stroke-width="2.5"/></g>
  </svg>`;
}
function giftPrizeArt(code, extra) {
  if (code === "b4" || code === "b12") return `<div class="gb-egg">${code === "b4" ? "🐉" : "✨"}</div>`;
  return `<div class="gb-prize-ic">${GIFT_PRIZES[code] ? GIFT_PRIZES[code].icon : "🎁"}</div>`;
}
function giftCss() {
  if (document.getElementById("giftCss")) return;
  const s = document.createElement("style");
  s.id = "giftCss";
  s.textContent = `
  .gb-wrap{background:radial-gradient(ellipse at top,#1F4D3A 0%,#12301F 70%);color:#FFF7EA}
  .gb-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.55rem}
  @media (min-width:560px){.gb-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:.7rem}}
  .gb-cell{position:relative;aspect-ratio:1/1.05;border-radius:1rem;display:flex;align-items:center;justify-content:center;transition:transform .15s}
  .gb-cell button{width:100%;height:100%;padding:.2rem;border-radius:1rem;background:transparent}
  .gb-cell button:not([disabled]):hover{transform:translateY(-3px) rotate(-2deg)}
  .gb-cell button:focus-visible{outline:3px solid #FFD45C;outline-offset:2px}
  .gb-cell button[disabled]{cursor:default}
  .gb-cell.is-locked .gb-svg{filter:saturate(.55) brightness(.85)}
  .gb-svg{width:100%;height:100%;overflow:visible}
  .gb-lid{transform-box:fill-box;transform-origin:50% 100%}
  .gb-cell.is-opening .gb-svg{animation:gbShake .5s ease-in-out}
  .gb-cell.is-opening .gb-lid{animation:gbLid .45s .45s ease-in forwards}
  @keyframes gbShake{0%,100%{transform:rotate(0)}20%{transform:rotate(-7deg)}40%{transform:rotate(7deg)}60%{transform:rotate(-5deg)}80%{transform:rotate(4deg)}}
  @keyframes gbLid{to{transform:translateY(-38px) rotate(-18deg);opacity:0}}
  .gb-open{background:#FFF7EA;border:3px dashed #C9B58F;border-radius:1rem;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#1E2A33;padding:.2rem;text-align:center}
  .gb-open .ic{font-size:1.7rem;line-height:1}
  .gb-open .nm{font-size:.68rem;font-weight:900;line-height:1.1;margin-top:.2rem}
  .gb-reveal{background:#FFF7EA;color:#1E2A33;border:3px solid #1E2A33;border-radius:1.5rem;box-shadow:6px 6px 0 #0B1F14}
  .gb-burst{position:relative;width:7rem;height:7rem;margin:1.75rem auto}
  .gb-burst::before{content:"";position:absolute;inset:-26px;background:conic-gradient(from 0deg,#FFD45C 0 10deg,transparent 10deg 30deg,#FFD45C 30deg 40deg,transparent 40deg 60deg,#FFD45C 60deg 70deg,transparent 70deg 90deg,#FFD45C 90deg 100deg,transparent 100deg 120deg,#FFD45C 120deg 130deg,transparent 130deg 150deg,#FFD45C 150deg 160deg,transparent 160deg 180deg,#FFD45C 180deg 190deg,transparent 190deg 210deg,#FFD45C 210deg 220deg,transparent 220deg 240deg,#FFD45C 240deg 250deg,transparent 250deg 270deg,#FFD45C 270deg 280deg,transparent 280deg 300deg,#FFD45C 300deg 310deg,transparent 310deg 330deg,#FFD45C 330deg 340deg,transparent 340deg 360deg);border-radius:50%;opacity:.55;animation:gbSpin 8s linear infinite;z-index:0}
  .gb-burst>*{position:relative;z-index:1}
  @keyframes gbSpin{to{transform:rotate(360deg)}}
  .gb-prize-ic,.gb-egg{font-size:4.2rem;line-height:1;width:7rem;height:7rem;margin:0 auto;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#fff;border:3px solid #1E2A33}
  .gb-egg{border-radius:50% 50% 46% 46%/58% 58% 42% 42%;background:radial-gradient(circle at 40% 30%,#5B4AA0,#1D1640);box-shadow:0 0 0 6px #FFD45C55}
  .gb-pop{animation:gbPop .5s cubic-bezier(.2,1.6,.4,1)}
  @keyframes gbPop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
  .gb-pick{border:3px solid #1E2A33;border-radius:1rem;background:#fff;padding:.4rem;text-align:center;color:#1E2A33}
  .gb-pick img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:.7rem;border:2px solid #1E2A33;background:#fff}
  .gb-pick.is-on{background:#FFE9A8;box-shadow:4px 4px 0 #1E2A33}
  .gb-pick[disabled]{opacity:.45}
  @media (prefers-reduced-motion:reduce){.gb-cell.is-opening .gb-svg,.gb-cell.is-opening .gb-lid,.gb-burst::before,.gb-pop{animation:none}}
  `;
  document.head.appendChild(s);
}

let GIFT_UI = null;   // { stu, wrap, busy }
// 完成任務後：直接跳出禮物盒
function giftAfterTicket(stu) {
  if (!stu || !questActive()) return;
  setTimeout(() => giftOpenModal(stu), 900);
}
async function giftOpenModal(stu) {
  if (!stu) return;
  giftCss();
  if (GIFT_UI && document.body.contains(GIFT_UI.wrap)) { GIFT_UI.stu = stu; giftRender(); return; }
  const wrap = document.createElement("div");
  wrap.id = "giftModal";
  wrap.className = "fixed inset-0 z-[96] k-overlay flex items-center justify-center p-3";
  wrap.innerHTML = `<div class="gb-wrap k-modal w-full max-w-xl max-h-[94vh] overflow-y-auto p-4 sm:p-6" style="border-color:#0B1F14"><p class="text-center font-bold py-10">打開禮物盒中…</p></div>`;
  document.body.appendChild(wrap);
  GIFT_UI = { stu, wrap, busy: false, view: "grid" };
  // 讀一次最新的資料（別的分頁可能剛開過）
  try {
    const fresh = await fetchStudent(stu.id);
    if (fresh) { stu.gift = fresh.gift; stu.wq = fresh.wq; stu.coins = fresh.coins; }
  } catch (e) { /* 讀不到就用手上的 */ }
  const pend = giftNorm(stu.gift).inv.pend;
  if (pend.length) giftChooser(pend[0]);
  else giftRender();
}
function giftClose() {
  if (!GIFT_UI) return;
  GIFT_UI.wrap.remove();
  GIFT_UI = null;
  if (typeof window.onGiftClosed === "function") window.onGiftClosed();
}
function giftPanel(html) { GIFT_UI.wrap.querySelector(".k-modal").innerHTML = html; }
function giftRender(note = "") {
  if (!GIFT_UI) return;
  const stu = GIFT_UI.stu;
  const g = giftFresh(stu.gift, stu.wq);
  const avail = giftAvail(g, stu.wq);
  const opened = giftOpened(g);
  if (!g.w) {
    giftPanel(`<p class="k-display text-3xl text-center">🎁 聖誕禮物盒</p>
      <p class="font-bold text-center mt-4">12/15（二）開始！完成每週任務就能開禮物。</p>
      <button type="button" class="k-btn k-btn--yellow w-full mt-6 py-3" onclick="giftClose()">關閉</button>`);
    return;
  }
  const cells = Array.from({ length: GIFT_BOXES }, (_, i) => {
    const code = g.op[i];
    if (code) {
      const P = GIFT_PRIZES[code] || { icon: "🎁", name: "" };
      return `<div class="gb-cell"><div class="gb-open"><span class="ic">${P.icon}</span><span class="nm">${escapeHtml(P.name)}</span></div></div>`;
    }
    const L = giftLookOf(stu.id, g.w, i);
    return `<div class="gb-cell ${avail ? "" : "is-locked"}" data-i="${i}"><button type="button" ${avail ? `onclick="giftPick(${i})" aria-label="打開第 ${i + 1} 個禮物"` : "disabled aria-label='還不能開'"}>${giftBoxSvg(L, i + 1)}</button></div>`;
  }).join("");
  giftPanel(`
    <div class="flex items-start justify-between gap-3">
      <div><p class="k-display text-3xl" style="color:#FFD45C">🎁 聖誕禮物盒</p>
        <p class="text-sm font-bold opacity-85 mt-1">${questWeekLabel(g.w)}・已經開了 ${opened} / ${GIFT_BOXES} 個</p></div>
      <button type="button" onclick="giftClose()" class="k-btn k-btn--sm bg-white" style="color:#1E2A33">關閉</button>
    </div>
    <div class="mt-3 rounded-2xl px-4 py-3 font-bold text-center ${avail ? "" : "opacity-90"}" style="background:${avail ? "#FFD45C" : "#ffffff22"};color:${avail ? "#1E2A33" : "#FFF7EA"}">
      ${avail ? `你有 <b class="text-2xl">${avail}</b> 次開禮物的機會，選一個盒子吧！` : "完成每週任務，就能再開一個禮物！"}
    </div>
    ${note ? `<p class="mt-2 text-center font-bold" style="color:#FFB4A2">${escapeHtml(note)}</p>` : ""}
    <div class="gb-grid mt-4">${cells}</div>
    <p class="text-xs font-bold opacity-75 mt-4 leading-relaxed">每週一 00:00 會換成全新的 20 個禮物，重新隨機擺放。盒子的樣子和裡面的獎品沒有關係喔！開過的盒子這週不能再開。</p>`);
}
async function giftPick(i) {
  if (!GIFT_UI || GIFT_UI.busy) return;
  GIFT_UI.busy = true;
  const cell = GIFT_UI.wrap.querySelector(`.gb-cell[data-i="${i}"]`);
  GIFT_UI.wrap.querySelectorAll(".gb-cell button").forEach(b => (b.disabled = true));
  if (cell) cell.classList.add("is-opening");
  const wait = new Promise(r => setTimeout(r, 950));
  let r;
  try { r = await giftOpenBox(GIFT_UI.stu, i); }
  catch (e) { console.error(e); r = { err: "網路好像有問題，請檢查網路後再試一次。" }; }
  await wait;
  if (!GIFT_UI) return;
  GIFT_UI.busy = false;
  if (r.err) { giftRender(r.err); return; }
  giftReveal(r);
}
function giftReveal(r) {
  const P = GIFT_PRIZES[r.code];
  const stu = GIFT_UI.stu;
  const avail = giftAvail(giftFresh(stu.gift, stu.wq), stu.wq);
  const choose = r.code === "sp" || r.code === "skin";
  const btn = choose
    ? `<button type="button" class="k-btn k-btn--yellow w-full mt-5 py-3 text-lg" onclick="giftChooseNext()">去挑選！</button>`
    : avail
      ? `<button type="button" class="k-btn k-btn--yellow w-full mt-5 py-3 text-lg" onclick="giftRender()">${r.code === "re" ? "再選一個盒子！" : `收下，繼續開（還有 ${avail} 次）`}</button>`
      : `<div class="grid grid-cols-2 gap-2 mt-5"><button type="button" class="k-btn bg-white py-3" onclick="giftRender()">看我的禮物盒</button>
         <button type="button" class="k-btn k-btn--yellow py-3" onclick="giftClose()">收下</button></div>`;
  giftPanel(`<div class="gb-reveal p-6 text-center gb-pop">
      <p class="font-black text-sm" style="color:#B45309">${P.big ? "🎉 大獎！" : "你打開了…"}</p>
      <div class="gb-burst">${giftPrizeArt(r.code, r.extra)}</div>
      <p class="k-display text-3xl">${escapeHtml(P.name)}</p>
      <p class="font-bold text-[#5B6B78] mt-2 leading-relaxed">${escapeHtml(P.desc || "")}${P.coins ? `（現在有 ${GIFT_UI.stu.coins || 0} 金幣）` : ""}</p>
      ${btn}
    </div>`);
}
function giftChooseNext() {
  const pend = giftNorm(GIFT_UI.stu.gift).inv.pend;
  if (pend.length) giftChooser(pend[0]); else giftRender();
}
function giftChooser(p) {
  if (!GIFT_UI) return;
  const stu = GIFT_UI.stu;
  const have = giftNorm(stu.gift).inv.skin;
  const isSp = p.t === "sp";
  const list = isSp ? GIFT_SP : GIFT_SKINS;
  GIFT_UI.pick = null;
  GIFT_UI.pend = p.k;
  giftPanel(`<div class="gb-reveal p-5">
      <p class="k-display text-2xl">${isSp ? "🎫 選一隻特殊角色" : "🎄 選一套聖誕造型"}</p>
      <p class="text-sm font-bold text-[#5B6B78] mt-1">${isSp ? "選好的角色會加入你的夥伴（已經有的話會再多一隻）。" : "造型只會改變樣子，攻擊和招式都一樣。還沒得到這隻角色也可以先選，得到後就能換上。已經選過的不能再選。"}</p>
      <div class="grid ${isSp ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"} gap-2 mt-4">
        ${list.map(x => {
          const owned = !isSp && have.includes(x.id);
          const img = isSp ? `images/campus/${x.id}.jpg` : `images/xmas/${x.id}.webp`;
          return `<button type="button" class="gb-pick" data-id="${x.id}" ${owned ? "disabled" : `onclick="giftChoosePick('${x.id}')"`}>
            <img src="${img}" alt="" loading="lazy"/>
            <div class="text-sm font-black mt-1 leading-tight">${escapeHtml(x.name)}</div>
            <div class="text-[11px] font-bold text-[#5B6B78] leading-tight">${owned ? "已經有了" : escapeHtml(x.from || "特殊角色")}</div></button>`;
        }).join("")}
      </div>
      <p id="giftChooseMsg" class="text-sm font-bold text-[#C2410C] mt-3 min-h-[1.25rem]"></p>
      <div class="grid grid-cols-2 gap-2 mt-1">
        <button type="button" class="k-btn bg-white py-3" onclick="giftClose()">等一下再選</button>
        <button type="button" id="giftChooseOk" class="k-btn k-btn--yellow py-3" onclick="giftChooseOk()" disabled style="opacity:.5">先選一個</button>
      </div>
    </div>`);
}
function giftChoosePick(id) {
  if (!GIFT_UI) return;
  GIFT_UI.pick = id;
  GIFT_UI.wrap.querySelectorAll(".gb-pick").forEach(b => b.classList.toggle("is-on", b.dataset.id === id));
  const all = [...GIFT_SP, ...GIFT_SKINS];
  const ok = document.getElementById("giftChooseOk");
  ok.disabled = false; ok.style.opacity = "";
  ok.textContent = `就選「${all.find(x => x.id === id).name}」`;
}
async function giftChooseOk() {
  if (!GIFT_UI || GIFT_UI.busy || !GIFT_UI.pick) return;
  GIFT_UI.busy = true;
  const id = GIFT_UI.pick;
  let r;
  try { r = await giftChoose(GIFT_UI.stu, GIFT_UI.pend, id); }
  catch (e) { console.error(e); r = { err: "存檔失敗，請檢查網路後再按一次。" }; }
  if (!GIFT_UI) return;
  GIFT_UI.busy = false;
  if (r.err) { const m = document.getElementById("giftChooseMsg"); if (m) m.textContent = r.err; return; }
  const isSp = GIFT_SP.some(x => x.id === id);
  const x = [...GIFT_SP, ...GIFT_SKINS].find(y => y.id === id);
  const stu = GIFT_UI.stu;
  const avail = giftAvail(giftFresh(stu.gift, stu.wq), stu.wq);
  const more = giftNorm(stu.gift).inv.pend.length;
  giftPanel(`<div class="gb-reveal p-6 text-center gb-pop">
      <img src="${isSp ? `images/campus/${id}.jpg` : `images/xmas/${id}.webp`}" alt="" class="w-44 h-44 mx-auto rounded-2xl border-[3px] border-[#1E2A33] object-cover bg-white"/>
      <p class="k-display text-2xl mt-3">${isSp ? `${escapeHtml(x.name)} 成為你的夥伴了！` : `得到「${escapeHtml(x.name)}」的聖誕造型！`}</p>
      <p class="font-bold text-[#5B6B78] mt-2">${isSp ? "在高第、校園的「我的夥伴」都看得到牠。" : id === "gHero" ? "到高第的魔法建築或校園的魔法探險點「高第」，就能換上聖誕服裝。" : "到高第的魔法建築或校園的魔法探險的「我的夥伴」點牠，就能換上聖誕造型。"}</p>
      <button type="button" class="k-btn k-btn--yellow w-full mt-5 py-3" onclick="${more ? "giftChooseNext()" : avail ? "giftRender()" : "giftClose()"}">${more ? "繼續挑選" : avail ? `繼續開禮物（還有 ${avail} 次）` : "太棒了！"}</button>
    </div>`);
}
// 首頁用：還有幾個禮物可以開、幾張兌換券還沒選
function giftStatus(stu) {
  const g = giftFresh(stu && stu.gift, stu && stu.wq);
  return { avail: giftAvail(g, stu && stu.wq), pend: g.inv.pend.length, opened: giftOpened(g), w: g.w };
}
