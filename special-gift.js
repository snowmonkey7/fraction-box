/* =========================================================
   校園的魔法探險｜補償禮物：自選一隻特殊角色（每位同學一次）
   之前探索機率有錯，稀有、傳說、特殊都遇不到；開放校園探險的同學登入或重新整理時，可以自己挑一隻特殊角色。
   領過的同學會記在 stu.campus.specialGift，不會再出現。
   index.html 和 campus.html 都會用到。
   ========================================================= */
const SPECIAL_GIFT_LIST = [
  { id: "wc36", name: "天線爆米花", skill: "爆米花連發", desc: "不用答題直接造成 25 點傷害，接下來 2 次答對每次多 8 點" },
  { id: "wc37", name: "大耳方方",   skill: "順風耳",     desc: "拿掉兩個錯的選項，這一題答對傷害變兩倍" },
  { id: "wc38", name: "冰角幽靈",   skill: "冰角護甲",   desc: "接下來 2 次答錯不受傷，並幫受傷最重的夥伴補 1 顆愛心" },
  { id: "wc39", name: "紫色漩渦",   skill: "紫色漩渦",   desc: "接下來 3 次答對每次多 8 點，下一次答錯不會受傷" }
];

function needSpecialGift(stu) {
  return !!stu && isCampusOpen(stu) && !(stu.campus && stu.campus.specialGift);
}

// onDone(id)：領完以後要做的事（例如重新畫畫面）
// opts.refetch = false：遊戲頁面裡直接改手上的資料（遊戲畫面正在用同一份資料）
function offerSpecialGift(stu, onDone, opts = {}) {
  if (!needSpecialGift(stu) || document.getElementById("specialGiftModal")) return;
  const wrap = document.createElement("div");
  wrap.id = "specialGiftModal";
  wrap.className = "fixed inset-0 z-[60] k-overlay flex items-center justify-center p-4";
  wrap.innerHTML = `<div class="k-modal max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 md:p-6">
    <p class="k-chip k-chip--special">校園的魔法探險・補償禮物</p>
    <p class="k-display text-2xl mt-2">選一隻特殊角色帶回家！</p>
    <p class="font-bold text-[#5B6B78] mt-1 text-sm">之前探索時稀有、傳說和特殊角色都遇不到，現在已經修好了。為了補償大家，請自己挑一隻特殊角色（只能選一次喔）。</p>
    <div class="grid grid-cols-2 gap-3 mt-4">
      ${SPECIAL_GIFT_LIST.map(m => `<button type="button" data-id="${m.id}" class="sg-pick text-left rounded-2xl border-[3px] border-[#1E2A33] bg-white p-3 hover:bg-[#FFF6D8] transition-colors">
        <div class="flex gap-3 items-center">
          <img src="images/campus/${m.id}.jpg" alt="" class="w-20 h-20 rounded-xl border-2 border-[#1E2A33] object-cover bg-white shrink-0"/>
          <div class="min-w-0">
            <b class="k-display text-lg">${m.name}</b>
            <div class="text-xs font-bold text-[#E0457B]">特殊・3 顆愛心</div>
            <div class="text-xs font-bold mt-1">招式「${m.skill}」</div>
            <div class="text-xs text-[#5B6B78] leading-snug">${m.desc}</div>
          </div>
        </div></button>`).join("")}
    </div>
    <p id="sgMsg" class="text-sm font-bold text-[#C2410C] mt-3 min-h-[1.25rem]"></p>
    <div class="flex justify-end gap-2 mt-2">
      <button type="button" id="sgLater" class="k-btn bg-white px-5 py-2">等一下再選</button>
      <button type="button" id="sgOk" class="k-btn k-btn--yellow px-6 py-2" disabled style="opacity:.5">就選牠了</button>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  let pick = null, busy = false;
  wrap.querySelectorAll(".sg-pick").forEach(b => b.addEventListener("click", () => {
    pick = b.dataset.id;
    wrap.querySelectorAll(".sg-pick").forEach(x => { x.style.background = x === b ? "#FFE9A8" : ""; x.style.boxShadow = x === b ? "4px 4px 0 #1E2A33" : ""; });
    const ok = wrap.querySelector("#sgOk"); ok.disabled = false; ok.style.opacity = "";
    ok.textContent = `就選「${SPECIAL_GIFT_LIST.find(m => m.id === pick).name}」`;
  }));
  wrap.querySelector("#sgLater").addEventListener("click", () => wrap.remove());
  wrap.querySelector("#sgOk").addEventListener("click", async () => {
    if (!pick || busy) return;
    busy = true;
    // 先重新讀一次最新的資料，避免蓋掉在別的分頁剛玩的進度
    if (opts.refetch !== false) try {
      const fresh = await fetchStudent(stu.id);
      if (fresh) { stu.gaudi = fresh.gaudi; stu.campus = fresh.campus; }
    } catch (e) { /* 讀不到就用手上的資料 */ }
    const g = (stu.gaudi && typeof stu.gaudi === "object") ? stu.gaudi : (stu.gaudi = {});
    const c = (stu.campus && typeof stu.campus === "object") ? stu.campus : (stu.campus = {});
    if (c.specialGift) { wrap.remove(); return; }
    if (!g.caught || typeof g.caught !== "object") g.caught = {};
    if (!g.everCaught || typeof g.everCaught !== "object") g.everCaught = {};
    g.caught[pick] = (Number(g.caught[pick]) || 0) + 1;
    g.everCaught[pick] = true;
    c.specialGift = { id: pick, t: Date.now() };
    try {
      await saveGameFields(stu, ["gaudi", "campus"], 0);
    } catch (e) {
      g.caught[pick] -= 1; if (!g.caught[pick]) delete g.caught[pick];
      delete c.specialGift;
      busy = false;
      wrap.querySelector("#sgMsg").textContent = "存檔失敗，請檢查網路後再按一次。";
      return;
    }
    const m = SPECIAL_GIFT_LIST.find(x => x.id === pick);
    wrap.querySelector(".k-modal").innerHTML = `<div class="text-center">
      <img src="images/campus/${m.id}.jpg" alt="" class="w-40 h-40 mx-auto rounded-2xl border-[3px] border-[#1E2A33] object-cover bg-white"/>
      <p class="k-display text-2xl mt-3">${m.name} 成為你的夥伴了！</p>
      <p class="font-bold text-[#5B6B78] mt-1">到〈校園的魔法探險〉的「我的夥伴」就能看到牠，打守護精靈時可以用招式「${m.skill}」。</p>
      <button type="button" id="sgDone" class="k-btn k-btn--yellow px-6 py-2 mt-5">太好了</button></div>`;
    wrap.querySelector("#sgDone").addEventListener("click", () => wrap.remove());
    if (onDone) onDone(pick);
  });
}
