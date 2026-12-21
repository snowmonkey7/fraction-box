/* =========================================================
   冬至湯圓（2026/12/21～2027/1/3）
   - 四隻特殊角色：湯圓、鮮肉湯圓、花生湯圓、芝麻湯圓
   - 活動期間，在可以收服夥伴的關卡（高第的魔法建築、校園的魔法探險）探索時，
     有 TY_RATE 的機率遇到其中一隻（四隻機率一樣；用傳說薰香時不會換成湯圓）
   - 冬至禮物：活動期間登入，在首頁打開公告就能隨機得到其中一隻（每人一次，記在 stu.gaudi.ty）
   - 活動結束後湯圓不會再出現，已經收服的湯圓會一直留著
   這個檔案要放在 campus-data.js 後面、gaudi-data.js 前面（首頁只載入這個檔案）
   ========================================================= */
const TY_START = Date.UTC(2026, 11, 20, 16, 0);   // 2026/12/21 00:00（台灣時間）
const TY_DAY = Date.UTC(2026, 11, 21, 16, 0);     // 2026/12/22 00:00：冬至
const TY_END = Date.UTC(2027, 0, 3, 16, 0);       // 2027/1/4 00:00（台灣時間）＝ 1/3 結束
const TY_RATE = 0.08;                             // 探索時遇到湯圓的機率
const TY_TIER = 3;                                // 強度相當於高第第 3 棟（跟校園的特殊角色一樣）
const tyActive = (t = Date.now()) => t >= TY_START && t < TY_END;

// b 固定是 "tangyuan"（不算在任何建築、教室的怪獸數裡）；attr 是融合時的屬性（特殊角色）
const TY_WILD = [
  { id: "wc40", b: "tangyuan", attr: "special", name: "湯圓",     rarity: 3, skill: "tyround" },
  { id: "wc41", b: "tangyuan", attr: "special", name: "鮮肉湯圓", rarity: 3, skill: "tymeat" },
  { id: "wc42", b: "tangyuan", attr: "special", name: "花生湯圓", rarity: 3, skill: "typeanut" },
  { id: "wc43", b: "tangyuan", attr: "special", name: "芝麻湯圓", rarity: 3, skill: "tysesame" }
];
const TY_MEAT_DAMAGE = 25;   // 鮮肉爆汁：直接造成的傷害
// 打守護精靈、Boss 時的招式（每場用一次）
const TY_SKILLS = {
  tyround:  { name: "團團圓圓", desc: "所有受傷的夥伴各補 1 顆愛心，而且下一次答錯不會受傷" },
  tymeat:   { name: "鮮肉爆汁", desc: `不用答題，直接造成 ${TY_MEAT_DAMAGE} 點傷害，而且下一次答對傷害變兩倍` },
  typeanut: { name: "花生香香", desc: "拿掉 1 個錯的選項，而且接下來 3 次答對每次多 8 點傷害" },
  tysesame: { name: "芝麻流心", desc: "接下來 3 次答對傷害都變 1.5 倍，而且下一次答錯不會受傷" }
};
const TY_PLACE = { id: "tangyuan", name: "冬至限定・12/21～1/3 在每個關卡都可能出現", tier: TY_TIER };
const tyImg = id => "images/campus/" + id + ".webp";
const isTyId = id => TY_WILD.some(m => m.id === id);
// 探索時：要不要換成湯圓（rnd 可以換成固定的亂數來測試）
function tyMaybe(rnd = Math.random, t = Date.now()) {
  if (!tyActive(t) || rnd() >= TY_RATE) return null;
  return TY_WILD[Math.floor(rnd() * TY_WILD.length)];
}

/* ---------------- 冬至禮物（首頁） ---------------- */
function needTyGift(stu) {
  return !!stu && tyActive() && !(stu.gaudi && stu.gaudi.ty);
}
function tyTitle(t = Date.now()) {
  return t < TY_DAY ? "明天就是冬至，老師請大家吃湯圓！" : "冬至已到，老師請大家吃湯圓！";
}
// 鍋子（鍋蓋會飛起來）
const TY_POT_SVG = `<svg viewBox="0 0 240 200" class="ty-pot" aria-hidden="true">
  <g class="ty-steam" fill="none" stroke="#C9D3DB" stroke-width="7" stroke-linecap="round">
    <path d="M90 70 q-12 -16 0 -32 q12 -16 0 -32"/><path d="M120 66 q-12 -16 0 -32 q12 -16 0 -32"/><path d="M150 70 q-12 -16 0 -32 q12 -16 0 -32"/>
  </g>
  <g class="ty-body">
    <rect x="22" y="112" width="22" height="14" rx="7" fill="#1E2A33"/><rect x="196" y="112" width="22" height="14" rx="7" fill="#1E2A33"/>
    <path d="M36 98 h168 v54 a28 28 0 0 1 -28 28 h-112 a28 28 0 0 1 -28 -28 z" fill="#E0457B" stroke="#1E2A33" stroke-width="5"/>
    <path d="M52 126 h136" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" opacity=".55"/>
  </g>
  <g class="ty-lid">
    <path d="M28 100 q92 -58 184 0 z" fill="#FFC83D" stroke="#1E2A33" stroke-width="5" stroke-linejoin="round"/>
    <rect x="104" y="56" width="32" height="16" rx="8" fill="#1E2A33"/>
  </g>
</svg>`;
const TY_CSS = `
#tyGiftModal .ty-pot{width:220px;height:auto;overflow:visible;display:block;margin:0 auto}
#tyGiftModal .ty-lid{transform-box:fill-box;transform-origin:50% 100%}
#tyGiftModal .ty-steam{opacity:0}
#tyGiftModal.is-shake .ty-pot{animation:tyShake .5s ease-in-out 2}
#tyGiftModal.is-open .ty-lid{animation:tyLid .9s cubic-bezier(.3,.8,.4,1) forwards}
#tyGiftModal.is-open .ty-steam{animation:tySteam 1.2s ease-out forwards}
#tyGiftModal .ty-got{animation:tyPop .6s cubic-bezier(.2,1.6,.4,1) both}
@keyframes tyShake{0%,100%{transform:rotate(0)}25%{transform:rotate(-4deg)}75%{transform:rotate(4deg)}}
@keyframes tyLid{0%{transform:translate(0,0) rotate(0);opacity:1}40%{transform:translate(10px,-70px) rotate(18deg);opacity:1}75%{transform:translate(95px,-62px) rotate(48deg);opacity:1}100%{transform:translate(150px,-40px) rotate(70deg);opacity:0}}
@keyframes tySteam{0%{opacity:0;transform:translateY(20px)}40%{opacity:1}100%{opacity:0;transform:translateY(-30px)}}
@keyframes tyPop{0%{transform:scale(.2) translateY(40px);opacity:0}100%{transform:scale(1) translateY(0);opacity:1}}
@media (prefers-reduced-motion:reduce){#tyGiftModal *{animation-duration:.01s!important}}`;

// 首頁：活動期間還沒領過，就跳出冬至公告；按「確認」後開鍋，隨機得到一隻湯圓
function offerTyGift(stu, onDone) {
  if (!needTyGift(stu) || document.getElementById("tyGiftModal")) return;
  // 一般公告還開著的話，等它關掉再出來
  if (document.querySelector("#noticeModal:not(.hidden), #specialGiftModal")) {
    setTimeout(() => offerTyGift(stu, onDone), 600);
    return;
  }
  if (!document.getElementById("tyGiftCss")) {
    const st = document.createElement("style"); st.id = "tyGiftCss"; st.textContent = TY_CSS; document.head.appendChild(st);
  }
  const wrap = document.createElement("div");
  wrap.id = "tyGiftModal";
  wrap.className = "fixed inset-0 z-[70] k-overlay flex items-center justify-center p-4";
  wrap.innerHTML = `<div class="k-modal max-w-md w-full max-h-[92vh] overflow-y-auto p-6 text-center">
    <p class="k-chip k-chip--special">冬至禮物</p>
    <p class="k-display text-2xl mt-3 leading-snug">${tyTitle()}</p>
    <div class="mt-4">${TY_POT_SVG}</div>
    <p class="font-bold text-[#5B6B78] mt-3 text-sm">鍋子裡煮好了一顆熱呼呼的湯圓，打開看看是哪一種！</p>
    <p id="tyMsg" class="text-sm font-bold text-[#C2410C] mt-2 min-h-[1.25rem]"></p>
    <button type="button" id="tyOk" class="k-btn k-btn--yellow w-full mt-2 text-lg py-3">確認</button>
  </div>`;
  document.body.appendChild(wrap);
  let busy = false;
  wrap.querySelector("#tyOk").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    const btn = wrap.querySelector("#tyOk");
    btn.disabled = true; btn.style.opacity = ".6"; btn.textContent = "開鍋中…";
    // 先讀最新的資料，避免蓋掉別的分頁剛玩的進度
    try {
      const fresh = await fetchStudent(stu.id);
      if (fresh) adoptFields(stu, fresh, ["gaudi"]);
    } catch (e) { /* 讀不到就用手上的資料 */ }
    const g = (stu.gaudi && typeof stu.gaudi === "object") ? stu.gaudi : (stu.gaudi = {});
    if (g.ty) { showTyGot(wrap, g.ty.id, onDone, true); return; }
    const m = TY_WILD[Math.floor(Math.random() * TY_WILD.length)];
    if (!g.caught || typeof g.caught !== "object") g.caught = {};
    if (!g.everCaught || typeof g.everCaught !== "object") g.everCaught = {};
    g.caught[m.id] = (Number(g.caught[m.id]) || 0) + 1;
    g.everCaught[m.id] = true;
    g.ty = { id: m.id, t: Date.now() };
    try {
      await saveGameFields(stu, ["gaudi"], 0);
    } catch (e) {
      g.caught[m.id] -= 1; if (!g.caught[m.id]) delete g.caught[m.id];
      delete g.ty;
      busy = false; btn.disabled = false; btn.style.opacity = ""; btn.textContent = "確認";
      if (e && (e.code === "kicked" || e.code === "stale-data")) return;   // 已經跳出提示了
      wrap.querySelector("#tyMsg").textContent = "存檔失敗，請檢查網路後再按一次。";
      return;
    }
    wrap.classList.add("is-shake");
    setTimeout(() => wrap.classList.add("is-open"), 1000);
    setTimeout(() => showTyGot(wrap, m.id, onDone, false), 2100);
  });
}
function showTyGot(wrap, id, onDone, already) {
  const m = TY_WILD.find(x => x.id === id) || TY_WILD[0], sk = TY_SKILLS[m.skill];
  wrap.querySelector(".k-modal").innerHTML = `
    <div class="ty-got">
      <p class="k-chip k-chip--special">${already ? "你已經領過了" : "冬至禮物"}</p>
      <img src="${tyImg(m.id)}" alt="" class="w-48 h-48 mx-auto mt-3 rounded-2xl border-[3px] border-[#1E2A33] object-cover bg-white"/>
      <p class="k-display text-2xl mt-3">你得到了「${m.name}」！</p>
      <p class="text-sm font-bold text-[#E0457B] mt-1">特殊角色・3 顆愛心</p>
      <p class="text-sm font-bold mt-2">招式「${sk.name}」：<span class="text-[#5B6B78]">${sk.desc}</span></p>
      <p class="text-xs font-bold text-[#5B6B78] mt-2">在〈高第的魔法建築〉、〈校園的魔法探險〉的「我的夥伴」可以看到牠，也能帶去 PvP。</p>
      <button type="button" id="tyNext" class="k-btn k-btn--yellow w-full mt-5 text-lg py-3">下一步</button>
    </div>`;
  wrap.querySelector("#tyNext").addEventListener("click", () => {
    wrap.querySelector(".k-modal").innerHTML = `
      <div class="ty-got text-left">
        <p class="k-chip k-chip--special">冬至限定</p>
        <p class="k-display text-2xl mt-3">湯圓夥伴出沒中！</p>
        <p class="font-bold mt-3 leading-relaxed">從 12/21 到 1/3，在可以收服夥伴的關卡（〈高第的魔法建築〉的建築、〈校園的魔法探險〉的教室）出發探索時，有機會遇到<b>湯圓夥伴</b>！</p>
        <ul class="mt-3 space-y-1 text-sm font-bold text-[#5B6B78] list-disc pl-5">
          <li>湯圓夥伴一共有 <b class="text-[#1E2A33]">4 種</b>，每一種都是特殊角色，各有不同的招式。</li>
          <li>每次探索有 ${Math.round(TY_RATE * 100)}% 的機率遇到湯圓夥伴。</li>
          <li>和特殊角色一樣，要用「高級書包」才能收服。</li>
          <li>1/3 以後湯圓夥伴就不會再出現了，已經收服的會一直留著。</li>
        </ul>
        <button type="button" id="tyDone" class="k-btn k-btn--yellow w-full mt-5 text-lg py-3">知道了</button>
      </div>`;
    wrap.querySelector("#tyDone").addEventListener("click", () => wrap.remove());
  });
  if (onDone) onDone(id);
}
