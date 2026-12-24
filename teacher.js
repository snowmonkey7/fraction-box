/* 教師端：名單管理、成績、匯出 */

/* ---------- 老師登入（選老師＋密碼） ---------- */
let currentTeacher = null;

function openTeacherLoginModal() {
  const sel = document.getElementById("selTeacher");
  sel.innerHTML = SITE.teachers.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("");
  try { const last = localStorage.getItem("kz_last_teacher"); if (last && SITE.teachers.some(t => t.id === last)) sel.value = last; } catch (e) {}
  document.getElementById("inputTeacherPwd").value = "";
  document.getElementById("modalTeacherLogin").classList.remove("hidden");
  setTimeout(() => document.getElementById("inputTeacherPwd").focus(), 100);
}

async function verifyTeacherLogin() {
  const t = SITE.teachers.find(x => x.id === document.getElementById("selTeacher").value);
  const pwd = document.getElementById("inputTeacherPwd").value.trim();
  if (!t || hashPassword(pwd) !== t.hash) {
    alert("密碼錯誤，請重新輸入！");
    return;
  }
  try { sessionStorage.setItem("kz_teacher_id", t.id); localStorage.setItem("kz_last_teacher", t.id); } catch (e) {}
  closeModal("modalTeacherLogin");
  await enterTeacher(t);
  if (t.mustChange) openChangePassword(true);
}

async function enterTeacher(t) {
  currentTeacher = t;
  document.getElementById("tchTitle").textContent = `${t.name}的班級學習儀表板`;
  document.getElementById("tchClassInfo").textContent =
    `管理座號開頭為 ${t.prefixes.join("、") || "（未設定）"} 的學生` + (t.testFrom ? `；${t.testFrom} 以後是測試帳號` : "");
  document.getElementById("viewTeacher").classList.remove("hidden");
  await refreshTeacherData();
}

// 這個座號是不是我班上的（只能新增、匯入自己班的學生）
function ownsStudentId(id) {
  const t = teacherOfStudent(id);
  return !!t && !!currentTeacher && t.id === currentTeacher.id;
}
function notMineMsg(ids) {
  return `下面這些座號不是你的班級（你的學生座號開頭是 ${currentTeacher.prefixes.join("、") || "未設定"}）：\n${ids.join("、")}\n\n如果需要調整，請找管理員。`;
}

/* ---------- 修改密碼 ---------- */
function openChangePassword(forced) {
  ["pwdOld", "pwdNew", "pwdNew2"].forEach(id => (document.getElementById(id).value = ""));
  document.getElementById("pwdForcedNote").classList.toggle("hidden", !forced);
  document.getElementById("btnPwdCancel").classList.toggle("hidden", !!forced);
  document.getElementById("modalChangePwd").classList.remove("hidden");
}

async function submitChangePassword() {
  const oldP = document.getElementById("pwdOld").value.trim();
  const p1 = document.getElementById("pwdNew").value.trim();
  const p2 = document.getElementById("pwdNew2").value.trim();
  await loadSettings();   // 先拿最新的老師名單，避免蓋掉別人的修改
  const t = SITE.teachers.find(x => x.id === currentTeacher.id);
  if (!t) { alert("找不到你的老師帳號，請找管理員。"); return; }
  if (hashPassword(oldP) !== t.hash) { alert("原本的密碼不對"); return; }
  if (p1.length < 4) { alert("新密碼至少 4 個字"); return; }
  if (p1 !== p2) { alert("兩次輸入的新密碼不一樣"); return; }
  if (p1 === oldP) { alert("新密碼不能和原本的一樣"); return; }
  t.hash = hashPassword(p1);
  t.mustChange = false;
  try {
    await saveSettings();
  } catch (e) { reportError("修改密碼", e); return; }
  currentTeacher = t;
  closeModal("modalChangePwd");
  alert("密碼已經改好了！下次登入請用新密碼。");
}

function exitTeacherView() {
  try { sessionStorage.removeItem("kz_teacher_id"); } catch (e) {}
  location.href = "index.html";
}

function switchTeacherTab(name) {
  ["fraction", "campus", "gaudi", "food", "power", "grow", "det", "pvp", "quest", "ava", "xmas", "sec"].forEach(t => {
    document.getElementById("tchPane_" + t).classList.toggle("hidden", t !== name);
    document.getElementById("tchTabBtn_" + t).className = t === name
      ? "px-4 py-2 rounded-xl font-black text-sm bg-slate-800 text-white shadow"
      : "px-4 py-2 rounded-xl font-black text-sm bg-white text-slate-600 border border-slate-200 hover:bg-slate-100";
  });
}

window.onPageReady = async () => {
  let tid = null;
  try { tid = sessionStorage.getItem("kz_teacher_id"); } catch (e) {}
  const t = tid && SITE.teachers.find(x => x.id === tid);
  if (t && !t.mustChange) await enterTeacher(t);
  else openTeacherLoginModal();
};

let cachedAllStudents = [];

async function refreshTeacherData() {
  let list;
  try {
    await dbReady;
    list = (await fetchAllStudents()).filter(s => ownsStudentId(s.id));   // 只看自己班
  } catch (e) {
    document.getElementById("teacherTableBody").innerHTML =
      `<tr><td colspan="11" class="py-8 text-center text-rose-500 font-bold whitespace-pre-line">讀取雲端資料失敗：\n${explainFirebaseError(e)}</td></tr>`;
    reportError("讀取全班資料", e);
    return;
  }
  cachedAllStudents = list;
  renderGaudiTeacher(list);
  renderDressTeacher(list);
  renderFoodTeacher(list);
  renderPvpTeacher(list);
  renderCampusTeacher(list);
  renderPowerTeacher(list);
  renderGrowTeacher(list);
  renderDetTeacher(list);
  renderQuestTeacher(list);
  renderAvaTeacher(list);
  renderXmasTeacher();
  loadSecTeacher();

  // 統計數據
  // 測試帳號不列入班級統計
  const statList = list.filter(s => !isTestAccount(s.id));
  const totalStudents = statList.length;
  let sumTotalQ = 0;
  let sumCorrectQ = 0;
  let clearedCount = 0;

  statList.forEach(s => {
    sumTotalQ += s.totalAnswered || 0;
    sumCorrectQ += s.correctCount || 0;
    if (getOwnedUniqueCount(s) >= TOTAL_TOYS) clearedCount += 1;
  });

  const avgAcc = sumTotalQ > 0 ? Math.round((sumCorrectQ / sumTotalQ) * 100) : 0;

  document.getElementById("tchStatStudents").textContent = `${totalStudents} 人`;
  document.getElementById("tchStatAvgAcc").textContent = `${avgAcc}%`;
  document.getElementById("tchStatTotalQ").textContent = `${sumTotalQ} 題`;
  document.getElementById("tchStatCleared").textContent = `${clearedCount} 人`;

  // 渲染學生列表
  const tbody = document.getElementById("teacherTableBody");
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" class="py-8 text-center text-slate-400">目前尚無學生帳號，請從上方建立。</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(s => {
    const acc = s.totalAnswered > 0 ? Math.round((s.correctCount / s.totalAnswered) * 100) : 0;
    const regOwned = TOYS.filter(t => t.type === "regular" && (s.toys?.[t.id] || 0) > 0).length;
    const hidOwned = TOYS.filter(t => t.type === "hidden" && (s.toys?.[t.id] || 0) > 0).length;
    const totalOwned = regOwned + hidOwned;
    const isCleared = totalOwned >= TOTAL_TOYS;

    return `
      <tr class="hover:bg-slate-50">
        <td class="py-3 px-3 font-black text-slate-800">${escapeHtml(s.id)}</td>
        <td class="py-3 px-3 font-bold text-slate-600">${escapeHtml(s.name)}</td>
        <td class="py-3 px-3 font-mono font-black tracking-widest">
          ${s.pin
            ? (showPins ? `<span class="text-indigo-700">${escapeHtml(s.pin)}</span>` : `<span class="text-slate-400">••••</span>`)
            : `<span class="text-xs font-bold text-rose-500 tracking-normal">未設定</span>`}
        </td>
        <td class="py-3 px-3 font-bold">${s.totalAnswered} 題</td>
        <td class="py-3 px-3 font-bold text-emerald-600">${s.correctCount} 題</td>
        <td class="py-3 px-3 font-black ${acc >= 80 ? "text-emerald-600" : (acc >= 60 ? "text-amber-600" : "text-slate-500")}">${acc}%</td>
        <td class="py-3 px-3">
          <span class="font-black text-slate-800">${totalOwned}/${TOTAL_TOYS}</span>
          <span class="text-xs text-slate-500 ml-1">(常規 ${regOwned}/${REG_TOYS.length}, 隱藏 ${hidOwned}/${HID_TOYS.length})</span>
        </td>
        <td class="py-3 px-3 text-xs font-bold text-indigo-600">🧩 ${s.shards || 0}/3 ｜ 🎁 ${s.availableBoxes || 0}</td>
        <td class="py-3 px-3 font-black text-amber-600 whitespace-nowrap">💰 ${s.coins || 0}</td>
        <td class="py-3 px-3">
          ${isCleared
            ? `<span class="bg-amber-100 text-amber-800 text-xs font-black px-2.5 py-1 rounded-full">🏆 已通關</span>`
            : `<span class="bg-slate-100 text-slate-500 text-xs font-bold px-2.5 py-1 rounded-full">進行中</span>`}
        </td>
        <td class="py-3 px-3 whitespace-nowrap">
          <button onclick="openStudentDetailModal('${escapeHtml(s.id)}')" class="text-xs bg-slate-800 hover:bg-slate-700 text-white font-bold px-3 py-1.5 rounded-lg">
            檢視明細
          </button>
          <button onclick="openEditStudentModal('${escapeHtml(s.id)}')" class="text-xs bg-amber-500 hover:bg-amber-600 text-white font-bold px-3 py-1.5 rounded-lg ml-1">
            ✏️ 編輯
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

async function teacherAddSingleStudent() {
  const id = document.getElementById("newStuId").value.trim();
  const name = document.getElementById("newStuName").value.trim();
  const pinInput = document.getElementById("newStuPin").value.trim();
  if (!id) {
    alert("請輸入班級座號！");
    return;
  }
  if (pinInput && !/^\d{4,8}$/.test(pinInput)) {
    alert("密碼請輸入 4～8 位數字！");
    return;
  }
  if (!ownsStudentId(id)) { alert(notMineMsg([id])); return; }
  const pin = pinInput || generatePin();
  try {
    await dbReady;
    const existing = await fetchStudent(id);
    if (existing) {
      alert(`帳號 ${id} 已經存在囉！要改姓名或密碼，請在下方名單按「✏️ 編輯」。`);
      return;
    }
    await saveStudent(createDefaultStudentObj(id, name, pin));
  } catch (e) {
    reportError("新增學生", e);
    return;
  }
  document.getElementById("newStuId").value = "";
  document.getElementById("newStuName").value = "";
  document.getElementById("newStuPin").value = "";
  await refreshTeacherData();
  alert(`已成功建立學生帳號：${id}\n密碼：${pin}`);
}

async function teacherBatchCreateStudents() {
  const prefix = document.getElementById("batchClassPrefix").value.trim();
  const start = parseInt(document.getElementById("batchStartNo").value, 10);
  const end = parseInt(document.getElementById("batchEndNo").value, 10);

  if (!prefix || isNaN(start) || isNaN(end) || start > end) {
    alert("請確認班級代號與座號起訖範圍正確！");
    return;
  }

  const notMine = [];
  for (let i = start; i <= end; i++) { const id = prefix + String(i).padStart(2, "0"); if (!ownsStudentId(id)) notMine.push(id); }
  if (notMine.length) { alert(notMineMsg(notMine)); return; }
  let created = 0;
  try {
    await dbReady;
    const existingIds = new Set((await fetchAllStudents()).map(s => s.id));
    const toCreate = [];
    for (let i = start; i <= end; i++) {
      const id = prefix + String(i).padStart(2, "0");
      if (!existingIds.has(id)) toCreate.push(createDefaultStudentObj(id, "", generatePin()));
    }
    await saveStudentsBulk(toCreate);
    created = toCreate.length;
  } catch (e) {
    reportError("批次建立學生", e);
    return;
  }
  await refreshTeacherData();
  alert(`批次建立完成！共新增了 ${created} 個學生帳號（已存在的帳號會自動保留原紀錄）。`);
}

/* ---------- 密碼顯示／補密碼／列印密碼條 ---------- */
let showPins = false;

function toggleShowPins() {
  showPins = !showPins;
  document.getElementById("btnTogglePins").textContent = showPins ? "🙈 隱藏密碼" : "👁️ 顯示密碼";
  refreshTeacherData();
}

async function fillMissingPins() {
  const missing = cachedAllStudents.filter(s => !s.pin);
  if (missing.length === 0) {
    alert("所有學生都已經有密碼了！");
    return;
  }
  if (!confirm(`有 ${missing.length} 位學生還沒有密碼，要幫他們各自產生一組 4 位數密碼嗎？`)) return;
  try {
    for (const s of missing) {
      await saveStudentFields(s.id, { pin: generatePin() });
    }
  } catch (e) {
    reportError("產生密碼", e);
  }
  await refreshTeacherData();
  alert("密碼已產生！可以按「🖨️ 列印密碼條」印出來發給學生。");
}

function printPinSlips() {
  const list = cachedAllStudents;
  if (list.length === 0) {
    alert("目前沒有學生資料");
    return;
  }
  const slips = list.map(s => `
    <div class="slip">
      <div class="t">${escapeHtml((SITE && SITE.siteTitle) || "遊戲教室")}</div>
      <div><b>${escapeHtml(s.id)}</b>　${escapeHtml(s.name)}</div>
      <div>密碼：<b class="pin">${s.pin ? escapeHtml(s.pin) : "（未設定）"}</b></div>
    </div>`).join("");
  const w = window.open("", "_blank");
  if (!w) {
    alert("瀏覽器擋住了新視窗，請允許此網站開啟彈出式視窗後再試一次。");
    return;
  }
  w.document.write(`<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><title>學生密碼條</title>
    <style>
      body{font-family:'Noto Sans TC',sans-serif;margin:12mm}
      .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0}
      .slip{border:1px dashed #999;padding:10px 12px;font-size:15px;line-height:1.7;break-inside:avoid}
      .t{font-size:11px;color:#666}
      .pin{font-size:20px;letter-spacing:4px}
      @media print{button{display:none}}
    </style></head><body>
    <button onclick="window.print()" style="font-size:16px;padding:6px 16px;margin-bottom:10px">🖨️ 列印</button>
    <div class="grid">${slips}</div></body></html>`);
  w.document.close();
}

/* ---------- 編輯學生：改名、改密碼、刪除 ---------- */
let editingStudentId = null;

function openEditStudentModal(studentId) {
  const s = cachedAllStudents.find(item => item.id === studentId);
  if (!s) return;
  editingStudentId = studentId;
  document.getElementById("editStuIdLabel").textContent = s.id;
  document.getElementById("editStuName").value = s.name || "";
  document.getElementById("editStuPin").value = s.pin || "";
  document.getElementById("modalEditStudent").classList.remove("hidden");
}

async function teacherSaveStudentEdit() {
  if (!editingStudentId) return;
  const name = document.getElementById("editStuName").value.trim();
  const pin = document.getElementById("editStuPin").value.trim();
  if (!name) {
    alert("姓名不能空白！");
    return;
  }
  if (pin && !/^\d{4,8}$/.test(pin)) {
    alert("密碼請輸入 4～8 位數字（留空代表不需要密碼）。");
    return;
  }
  if (!pin && !confirm("密碼留空的話，任何人輸入這個座號都能直接登入。確定要這樣設定嗎？")) return;
  try {
    await saveStudentFields(editingStudentId, { name, pin });
  } catch (e) {
    reportError("儲存修改", e);
    return;
  }
  closeModal("modalEditStudent");
  await refreshTeacherData();
}

async function teacherDeleteStudent() {
  if (!editingStudentId) return;
  const s = cachedAllStudents.find(item => item.id === editingStudentId) || { id: editingStudentId, name: "" };
  const typed = prompt(
    `⚠️ 確定要刪除 ${s.id} ${s.name} 嗎？\n這位學生的作答紀錄與公仔會全部刪除，無法復原。\n\n請輸入座號「${s.id}」確認刪除：`
  );
  if (typed === null) return;
  if (typed.trim() !== s.id) {
    alert("座號不符，已取消刪除。");
    return;
  }
  try {
    await deleteStudentRecord(s.id);
  } catch (e) {
    reportError("刪除帳號", e);
    return;
  }
  closeModal("modalEditStudent");
  editingStudentId = null;
  await refreshTeacherData();
  alert(`已刪除帳號 ${s.id}。`);
}

/* ---------- 貼上名單匯入 ---------- */
async function teacherImportRoster() {
  const text = document.getElementById("importRosterText").value;
  const rows = [];
  const badLines = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const parts = line.trim().split(/[\s,，]+/).filter(Boolean);
    if (parts.length === 0) return;
    const id = parts[0];
    let pin = "";
    let nameParts = parts.slice(1);
    if (nameParts.length >= 2 && /^\d{4,8}$/.test(nameParts[nameParts.length - 1])) {
      pin = nameParts.pop();
    }
    const name = nameParts.join(" ");
    if (!/^\d{5}$/.test(id) || !name) {
      badLines.push(`第 ${i + 1} 行：${line.trim()}`);
      return;
    }
    rows.push({ id, name, pin });
  });

  if (badLines.length) {
    alert("下列幾行格式不正確（需要「5 碼座號 姓名 密碼」），請修正後再匯入：\n\n" + badLines.join("\n"));
    return;
  }
  const notMine = rows.filter(r => !ownsStudentId(r.id)).map(r => r.id);
  if (notMine.length) { alert(notMineMsg(notMine)); return; }
  if (rows.length === 0) {
    alert("請先貼上名單！");
    return;
  }
  const noPin = rows.filter(r => !r.pin).length;
  if (!confirm(`即將匯入 ${rows.length} 位學生${noPin ? `（其中 ${noPin} 位沒有填密碼，會自動產生）` : ""}。\n已存在的帳號只更新姓名與密碼，作答紀錄會保留。確定匯入嗎？`)) return;

  let updated = 0, created = 0;
  try {
    await dbReady;
    const existingIds = new Set((await fetchAllStudents()).map(s => s.id));
    const toCreate = [];
    for (const r of rows) {
      const pin = r.pin || generatePin();
      if (existingIds.has(r.id)) {
        await saveStudentFields(r.id, { name: r.name, pin });
        updated++;
      } else {
        toCreate.push(createDefaultStudentObj(r.id, r.name, pin));
      }
    }
    await saveStudentsBulk(toCreate);
    created = toCreate.length;
  } catch (e) {
    reportError("匯入名單", e);
    await refreshTeacherData();
    return;
  }
  document.getElementById("importRosterText").value = "";
  await refreshTeacherData();
  alert(`匯入完成！更新 ${updated} 位、新增 ${created} 位。`);
}

function openStudentDetailModal(studentId) {
  const s = cachedAllStudents.find(item => item.id === studentId);
  if (!s) return;

  document.getElementById("detailModalTitle").textContent = `📊 ${s.id} ${s.name || ""} — 詳細學習與公仔報告`;
  const toyBadges = TOYS.map(t => {
    const cnt = s.toys?.[t.id] || 0;
    return `
      <div class="p-2 rounded-xl border text-center ${cnt > 0 ? "bg-amber-50 border-amber-300" : "bg-slate-50 border-slate-200 opacity-50"}">
        <div class="font-black text-xs">${t.name}</div>
        <div class="text-[11px] font-bold ${t.type === "hidden" ? "text-pink-600" : "text-slate-500"}">
          ${t.type === "hidden" ? "隱藏" : "常規"} ×${cnt}
        </div>
      </div>
    `;
  }).join("");

  const logsHTML = (s.recentLogs || []).slice(0, 10).map(l => `
    <div class="flex justify-between py-1.5 border-b border-slate-100 text-xs">
      <span>#${l.qId} ${l.expr}</span>
      <span class="${l.isCorrect ? "text-emerald-600 font-bold" : "text-rose-600 font-bold"}">
        作答：${l.userAns} ${l.isCorrect ? "⭕" : `❌ (正解 ${l.correctAns})`}
      </span>
    </div>
  `).join("") || `<p class="text-xs text-slate-400">尚無作答紀錄</p>`;

  document.getElementById("detailModalBody").innerHTML = `
    <div>
      <div class="mb-3 px-3 py-2 rounded-xl text-xs font-bold ${(s.lockCount || 0) > 0 ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-slate-50 text-slate-500 border border-slate-200"}">
        ⚠️ 因短時間連續答錯（疑似亂猜）被暫停作答：<b>${s.lockCount || 0}</b> 次
      </div>
      <div class="mb-3 px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
        💰 目前金幣：<b>${s.coins || 0}</b>（所有遊戲共用）
      </div>
      <div class="font-black text-slate-700 mb-2">🧸 公仔收集明細（共 ${getOwnedUniqueCount(s)} / ${TOTAL_TOYS} 款）：</div>
      <div class="grid grid-cols-5 gap-2">${toyBadges}</div>
    </div>
    <div>
      <div class="font-black text-slate-700 mb-2">📝 最近 10 筆作答紀錄：</div>
      <div class="bg-slate-50 p-3 rounded-2xl">${logsHTML}</div>
    </div>
  `;
  document.getElementById("modalStudentDetail").classList.remove("hidden");
}

function exportClassCSV() {
  if (cachedAllStudents.length === 0) {
    alert("目前沒有資料可匯出");
    return;
  }
  const headers = ["班級座號", "姓名", "密碼", "已答題數", "答對題數", "正確率(%)", `收集公仔種數(滿${TOTAL_TOYS})`, "常規款數", "隱藏款數", "剩餘碎片", "待抽盲盒", "是否通關", "亂猜被暫停次數", "金幣"];
  const rows = cachedAllStudents.map(s => {
    const acc = s.totalAnswered > 0 ? Math.round((s.correctCount / s.totalAnswered) * 100) : 0;
    const reg = TOYS.filter(t => t.type === "regular" && (s.toys?.[t.id] || 0) > 0).length;
    const hid = TOYS.filter(t => t.type === "hidden" && (s.toys?.[t.id] || 0) > 0).length;
    const total = reg + hid;
    return [s.id, s.name || "", s.pin ? "'" + s.pin : "", s.totalAnswered, s.correctCount, acc, total, reg, hid, s.shards || 0, s.availableBoxes || 0, total >= TOTAL_TOYS ? "是" : "否", s.lockCount || 0, s.coins || 0];
  });

  const csvContent = "\uFEFF" + [headers, ...rows].map(e => e.join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${currentTeacher ? currentTeacher.name : "班級"}_充滿分數的盲盒店成績_${new Date().toISOString().slice(0,10)}.csv`;
  link.click();
}


/* ---------- 高第的魔法建築 ---------- */
function renderGaudiTeacher(list) {
  if (typeof GAUDI_QUESTIONS === "undefined") return;
  let players = 0, sumA = 0, sumC = 0, cleared = 0;
  const wrongTotals = {};
  const rows = list.map(s => {
    const g = s.gaudi || {};
    const a = Number(g.answered) || 0, c = Number(g.correct) || 0;
    const beaten = g.beaten || {};
    const caught = g.caught || {};
    const isTest = isTestAccount(s.id);
    if (!isTest) {   // 測試帳號不列入班級統計和最常錯的題目
      if (a > 0) players += 1;
      sumA += a; sumC += c;
      if (g.cleared) cleared += 1;
      Object.entries(g.wrongCounts || {}).forEach(([id, n]) => { wrongTotals[id] = (wrongTotals[id] || 0) + (Number(n) || 0); });
    }
    let at = 0;
    BUILDINGS.forEach((b, i) => { if (i === 0 || beaten[BUILDINGS[i - 1].guardians[2]]) at = i; });
    const gN = GUARDIANS.filter(x => beaten[x.id]).length;
    const ever = g.everCaught || {};
    const wN = WILD.filter(x => ever[x.id] || (caught[x.id] || 0) > 0).length;
    const acc = a ? Math.round(c / a * 100) : 0;
    const dayCoins = g.dayKey === new Date().toLocaleDateString("sv-SE") ? (g.dayCoins || 0) : 0;
    const openN = getGaudiOpen(s);
    return `
      <tr class="hover:bg-slate-50 ${openN ? "" : "bg-slate-50/60"}">
        <td class="py-2.5 px-3"><input type="checkbox" class="gdChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
        <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
        <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}<div class="text-[11px] text-amber-600 font-bold">金幣 ${s.coins || 0}</div></td>
        <td class="py-2.5 px-3">
          <select onchange="setGaudiOpen('${escapeHtml(s.id)}', this.value, this)"
            class="border-2 rounded-lg px-1.5 py-1 font-bold text-xs ${openN ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500"}">
            ${gaudiOpenOptions(openN)}
          </select>
        </td>
        <td class="py-2.5 px-3 font-bold">${a ? (g.cleared ? "🏆 全部通關" : BUILDINGS[at].name) : '<span class="text-slate-400">還沒玩</span>'}</td>
        <td class="py-2.5 px-3 font-bold">${gN} / ${GUARDIANS.length}</td>
        <td class="py-2.5 px-3 font-bold">${wN} / ${WILD.length}</td>
        <td class="py-2.5 px-3 font-bold">${a} 題</td>
        <td class="py-2.5 px-3 font-black ${acc >= 80 ? "text-emerald-600" : (acc >= 60 ? "text-amber-600" : "text-slate-500")}">${a ? acc + "%" : "—"}</td>
        <td class="py-2.5 px-3 font-bold ${g.lockCount ? "text-rose-600" : "text-slate-400"}">${g.lockCount || 0}</td>
        <td class="py-2.5 px-3 font-bold text-amber-600">${dayCoins} / ${GAUDI_DAILY_COIN_CAP}</td>
      </tr>`;
  });
  document.getElementById("gdBulkOpen").innerHTML = gaudiOpenOptions(1);
  document.getElementById("gdCheckAll").checked = false;
  document.getElementById("gdStatPlayers").textContent = `${players} 人`;
  document.getElementById("gdStatAcc").textContent = `${sumA ? Math.round(sumC / sumA * 100) : 0}%`;
  document.getElementById("gdStatTotal").textContent = `${sumA} 題`;
  document.getElementById("gdStatCleared").textContent = `${cleared} 人`;
  document.getElementById("gdTableBody").innerHTML = rows.join("") ||
    `<tr><td colspan="11" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
  const top = Object.entries(wrongTotals).sort((x, y) => y[1] - x[1]).slice(0, 10);
  document.getElementById("gdWrongList").innerHTML = top.length ? top.map(([id, n], i) => {
    const q = GAUDI_QUESTIONS.find(x => x.id === id);
    if (!q) return "";
    const bName = (BUILDINGS.find(b => b.id === q.b) || {}).name || "";
    return `<li class="flex gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
      <span class="font-black text-slate-400 w-6">${i + 1}</span>
      <div class="flex-1">
        <div class="font-bold text-slate-800">${escapeHtml(q.q)}</div>
        <div class="text-xs text-slate-500 mt-1">${bName}・${escapeHtml(q.t)}・答案：<b class="text-emerald-700">${escapeHtml(q.a)}</b></div>
      </div>
      <span class="font-black text-rose-600 whitespace-nowrap">錯 ${n} 次</span>
    </li>`;
  }).join("") : `<li class="text-slate-400">還沒有人答錯過。</li>`;
}

// 開放範圍：0 = 不能玩，1～4 = 開放到第幾棟
function gaudiOpenOptions(selected) {
  const labels = ["不能玩", ...BUILDINGS.map((b, i) => i === BUILDINGS.length - 1 ? "全部開放" : `到${b.name}`)];
  return labels.map((t, i) => `<option value="${i}" ${i === selected ? "selected" : ""}>${i ? i + ". " : ""}${t}</option>`).join("");
}

async function setGaudiOpen(id, value, selectEl) {
  const n = Number(value);
  try {
    await saveStudentFields(id, { gaudiOpen: n });
    const s = cachedAllStudents.find(x => x.id === id);
    if (s) s.gaudiOpen = n;
    if (selectEl) {
      selectEl.className = "border-2 rounded-lg px-1.5 py-1 font-bold text-xs " + (n ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500");
    }
  } catch (e) {
    reportError("儲存開放設定", e);
    refreshTeacherData();
  }
}

function checkGaudiRange() {
  const from = document.getElementById("gdRangeFrom").value.trim();
  const to = document.getElementById("gdRangeTo").value.trim() || from;
  if (!from) { alert("請輸入座號，例如 50122"); return; }
  let n = 0;
  document.querySelectorAll(".gdChk").forEach(c => {
    const hit = c.value >= from && c.value <= to && c.value.length === from.length;
    c.checked = hit;
    if (hit) n += 1;
  });
  document.getElementById("gdBulkMsg").textContent = `已勾選 ${n} 位`;
}

async function applyGaudiOpenBulk() {
  const ids = gdCheckedIds();
  if (ids.length === 0) { alert("請先勾選同學"); return; }
  const n = Number(document.getElementById("gdBulkOpen").value);
  const msg = document.getElementById("gdBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) await saveStudentFields(id, { gaudiOpen: n });
    msg.textContent = `已更新 ${ids.length} 位`;
    await refreshTeacherData();
    document.getElementById("gdBulkMsg").textContent = `已更新 ${ids.length} 位`;
  } catch (e) {
    reportError("儲存開放設定", e);
    msg.textContent = "";
  }
}

// 勾選的同學
function gdCheckedIds() { return [...document.querySelectorAll(".gdChk:checked")].map(c => c.value); }

// 重置高第進度：清空怪獸、守護精靈、球、答題紀錄，金幣歸零；保留老師設定的開放範圍
async function resetGaudiProgress() {
  const ids = gdCheckedIds();
  if (ids.length === 0) { alert("請先勾選要重置的同學"); return; }
  const names = ids.map(id => (cachedAllStudents.find(s => s.id === id) || {}).name || id).join("、");
  if (!confirm(`確定要重置這 ${ids.length} 位同學的高第進度嗎？\n${names}\n\n會清空：怪獸、守護精靈、寶貝球、答題紀錄，金幣也會歸零。\n開放範圍會保留。這個動作不能復原。`)) return;
  const msg = document.getElementById("gdBulkMsg");
  msg.textContent = "重置中…";
  try {
    for (const id of ids) await saveStudentFields(id, { gaudi: null, coins: 0 });
    await refreshTeacherData();
    document.getElementById("gdBulkMsg").textContent = `已重置 ${ids.length} 位`;
  } catch (e) {
    reportError("重置進度", e);
    msg.textContent = "";
  }
}

// 幫勾選的同學加（或扣）金幣
async function giveCoinsBulk() {
  const ids = gdCheckedIds();
  if (ids.length === 0) { alert("請先勾選同學"); return; }
  const n = parseInt(document.getElementById("gdCoinAmount").value, 10);
  if (!Number.isFinite(n) || n === 0) { alert("請輸入金幣數量，例如 10（要扣金幣就輸入 -10）"); return; }
  if (!confirm(`確定要幫 ${ids.length} 位同學每人${n > 0 ? "加" : "扣"} ${Math.abs(n)} 金幣嗎？`)) return;
  const msg = document.getElementById("gdBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) {
      const s = cachedAllStudents.find(x => x.id === id);
      // 扣金幣時不讓金幣變成負數
      const delta = n < 0 && s ? Math.max(n, -(s.coins || 0)) : n;
      if (delta) await addCoinsToStudent(id, delta);
    }
    await refreshTeacherData();
    document.getElementById("gdBulkMsg").textContent = `已${n > 0 ? "加" : "扣"}金幣給 ${ids.length} 位`;
  } catch (e) {
    reportError("調整金幣", e);
    msg.textContent = "";
  }
}


/* ---------- 對稱換裝扭蛋 ---------- */
function dressOpenOptions(selected) {
  const labels = ["不能玩", ...DRESS_MACHINES.map((m, i) => i === DRESS_MACHINES.length - 1 ? "全部開放" : `前 ${i + 1} 台（到${m.name}）`)];
  return labels.map((t, i) => `<option value="${i}" ${i === selected ? "selected" : ""}>${t}</option>`).join("");
}
function renderDressTeacher(list) {
  if (typeof DRESS_ITEMS === "undefined") return;
  let players = 0, sumA = 0, sumC = 0, draws = 0;
  const wrongT = {};
  const rows = list.map(s => {
    const d = s.dress || {};
    const a = Number(d.answered) || 0, c = Number(d.correct) || 0;
    const inv = d.inv || {};
    const isTest = isTestAccount(s.id);
    if (!isTest) {
      if (a > 0) players += 1;
      sumA += a; sumC += c; draws += Number(d.draws) || 0;
      Object.entries(d.wrong || {}).forEach(([k, n]) => { wrongT[k] = (wrongT[k] || 0) + (Number(n) || 0); });
    }
    const owned = DRESS_ITEMS.filter(i => inv[i.id] > 0);
    const sr = owned.filter(i => i.r === "S").length;
    const worst = Object.entries(d.wrong || {}).sort((x, y) => y[1] - x[1])[0];
    const openN = Math.max(0, Math.min(DRESS_MACHINES.length, Number(s.dressOpen) || 0));
    const acc = a ? Math.round(c / a * 100) : 0;
    return `<tr class="hover:bg-slate-50 ${openN ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="dsChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}<div class="text-[11px] text-amber-600 font-bold">金幣 ${s.coins || 0}</div></td>
      <td class="py-2.5 px-3"><select onchange="setDressOpen('${escapeHtml(s.id)}', this.value, this)" class="border-2 rounded-lg px-1.5 py-1 font-bold text-xs ${openN ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500"}">${dressOpenOptions(openN)}</select></td>
      <td class="py-2.5 px-3 font-bold">${Number(d.draws) || 0} 次</td>
      <td class="py-2.5 px-3 font-bold">${owned.length} / ${DRESS_ITEMS.length}</td>
      <td class="py-2.5 px-3 font-bold">${sr}</td>
      <td class="py-2.5 px-3 font-bold">${a} 題</td>
      <td class="py-2.5 px-3 font-black ${acc >= 80 ? "text-emerald-600" : (acc >= 60 ? "text-amber-600" : "text-slate-500")}">${a ? acc + "%" : "—"}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${worst ? `${Q_TYPE_NAMES[worst[0]] || worst[0]}（${worst[1]}）` : "—"}</td>
    </tr>`;
  });
  document.getElementById("dsBulkOpen").innerHTML = dressOpenOptions(DRESS_MACHINES.length);
  document.getElementById("dsCheckAll").checked = false;
  document.getElementById("dsStatPlayers").textContent = `${players} 人`;
  document.getElementById("dsStatAcc").textContent = `${sumA ? Math.round(sumC / sumA * 100) : 0}%`;
  document.getElementById("dsStatTotal").textContent = `${sumA} 題`;
  document.getElementById("dsStatDraws").textContent = `${draws} 次`;
  document.getElementById("dsTableBody").innerHTML = rows.join("") || `<tr><td colspan="10" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
  const types = Object.entries(wrongT).sort((x, y) => y[1] - x[1]);
  const max = types.length ? types[0][1] : 1;
  document.getElementById("dsWrongTypes").innerHTML = types.length ? types.map(([k, n]) => `
    <div class="flex items-center gap-3"><span class="w-32 text-sm font-bold">${Q_TYPE_NAMES[k] || k}</span>
      <div class="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-rose-400" style="width:${n / max * 100}%"></div></div>
      <span class="w-14 text-right text-sm font-black text-rose-600">${n} 次</span></div>`).join("")
    : `<p class="text-slate-400 text-sm">還沒有人答錯過。</p>`;
}
async function setDressOpen(id, value, selectEl) {
  const n = Number(value);
  try {
    await saveStudentFields(id, { dressOpen: n });
    const s = cachedAllStudents.find(x => x.id === id);
    if (s) s.dressOpen = n;
    if (selectEl) selectEl.className = "border-2 rounded-lg px-1.5 py-1 font-bold text-xs " + (n ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500");
  } catch (e) { reportError("儲存開放設定", e); refreshTeacherData(); }
}
const dsCheckedIds = () => [...document.querySelectorAll(".dsChk:checked")].map(c => c.value);
function checkDressRange() {
  const from = document.getElementById("dsRangeFrom").value.trim();
  const to = document.getElementById("dsRangeTo").value.trim() || from;
  if (!from) { alert("請輸入座號，例如 50122"); return; }
  let n = 0;
  document.querySelectorAll(".dsChk").forEach(c => {
    const hit = c.value >= from && c.value <= to && c.value.length === from.length;
    c.checked = hit; if (hit) n += 1;
  });
  document.getElementById("dsBulkMsg").textContent = `已勾選 ${n} 位`;
}
async function applyDressOpenBulk() {
  const ids = dsCheckedIds();
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = Number(document.getElementById("dsBulkOpen").value);
  const msg = document.getElementById("dsBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) await saveStudentFields(id, { dressOpen: n });
    await refreshTeacherData();
    document.getElementById("dsBulkMsg").textContent = `已更新 ${ids.length} 位`;
  } catch (e) { reportError("儲存開放設定", e); msg.textContent = ""; }
}
async function resetDressProgress() {
  const ids = dsCheckedIds();
  if (!ids.length) { alert("請先勾選要重置的同學"); return; }
  const names = ids.map(id => (cachedAllStudents.find(s => s.id === id) || {}).name || id).join("、");
  if (!confirm(`確定要重置這 ${ids.length} 位同學的換裝進度嗎？\n${names}\n\n會清空：角色造型、所有衣服、扭蛋與答題紀錄。金幣不會動。\n開放設定會保留。這個動作不能復原。`)) return;
  const msg = document.getElementById("dsBulkMsg");
  msg.textContent = "重置中…";
  try {
    for (const id of ids) await saveStudentFields(id, { dress: null });
    await refreshTeacherData();
    document.getElementById("dsBulkMsg").textContent = `已重置 ${ids.length} 位`;
  } catch (e) { reportError("重置進度", e); msg.textContent = ""; }
}
async function giveCoinsBulkDress() {
  const ids = dsCheckedIds();
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = parseInt(document.getElementById("dsCoinAmount").value, 10);
  if (!Number.isFinite(n) || n === 0) { alert("請輸入金幣數量，例如 10（要扣金幣就輸入 -10）"); return; }
  if (!confirm(`確定要幫 ${ids.length} 位同學每人${n > 0 ? "加" : "扣"} ${Math.abs(n)} 金幣嗎？`)) return;
  const msg = document.getElementById("dsBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) {
      const s = cachedAllStudents.find(x => x.id === id);
      const delta = n < 0 && s ? Math.max(n, -(s.coins || 0)) : n;
      if (delta) await addCoinsToStudent(id, delta);
    }
    await refreshTeacherData();
    document.getElementById("dsBulkMsg").textContent = `已${n > 0 ? "加" : "扣"}金幣給 ${ids.length} 位`;
  } catch (e) { reportError("調整金幣", e); msg.textContent = ""; }
}


/* ---------- 對稱的美食街 ---------- */
const FOOD_MATH_TYPES = { find: "找線對稱圖形", axes: "數對稱軸", isAxis: "判斷對稱軸", pair: "對稱點、邊、角", prop: "線對稱的性質", grid: "方格畫另一半", poly: "多邊形的對稱軸", tf: "觀念是非題", dist: "方格上的對稱點", peri: "對稱邊與周長", tri: "等腰三角形的角", gridPick: "選出正確的另一半", gridPt: "方格上的對稱點", gridSym: "方格圖案是否對稱" };
function foodTypeName(k) {
  if (k.startsWith("z_")) return "國語・" + ((typeof ZH_TYPE_NAMES !== "undefined" && ZH_TYPE_NAMES[k.slice(2)]) || k.slice(2));
  if (k.startsWith("m_")) return "數學・" + (FOOD_MATH_TYPES[k.slice(2)] || k.slice(2));
  return k;
}
function renderFoodTeacher(list) {
  if (typeof FOOD_DISHES === "undefined") return;
  let players = 0, sumA = 0, sumC = 0, draws = 0, zhWrong = 0, mWrong = 0;
  const wrongT = {};
  const rows = list.map(s => {
    const f = s.food || {};
    const a = Number(f.answered) || 0, c = Number(f.correct) || 0;
    const isTest = isTestAccount(s.id);
    const wrong = f.wrong || {};
    if (!isTest) {
      if (a > 0) players += 1;
      sumA += a; sumC += c; draws += Number(f.draws) || 0;
      Object.entries(wrong).forEach(([k, n]) => {
        n = Number(n) || 0; wrongT[k] = (wrongT[k] || 0) + n;
        if (k.startsWith("z_")) zhWrong += n; else mWrong += n;
      });
    }
    const seen = FOOD_INGS.filter(i => (f.seen || {})[i.id]).length;
    const found = FOOD_DISHES.filter(d => (f.found || {})[d.id]).length;
    const made = Object.values(f.made || {}).reduce((x, y) => x + (Number(y) || 0), 0);
    const worst = Object.entries(wrong).sort((x, y) => y[1] - x[1])[0];
    const open = (Number(s.foodOpen) || 0) > 0;
    const acc = a ? Math.round(c / a * 100) : 0;
    return `<tr class="hover:bg-slate-50 ${open ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="fdChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}<div class="text-[11px] text-amber-600 font-bold">金幣 ${s.coins || 0}</div></td>
      <td class="py-2.5 px-3"><select onchange="setFoodOpen('${escapeHtml(s.id)}', this.value, this)" class="border-2 rounded-lg px-1.5 py-1 font-bold text-xs ${open ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500"}">
        <option value="0" ${open ? "" : "selected"}>不開放</option><option value="1" ${open ? "selected" : ""}>開放</option></select></td>
      <td class="py-2.5 px-3 font-bold">${Number(f.draws) || 0} 次</td>
      <td class="py-2.5 px-3 font-bold">${seen} / ${FOOD_INGS.length}</td>
      <td class="py-2.5 px-3 font-bold">${found} / ${FOOD_DISHES.length}</td>
      <td class="py-2.5 px-3 font-bold">${made} 份<div class="text-[11px] text-slate-500">完美 ${Number(f.perfects) || 0} / ${Number(f.plates) || 0} 次</div></td>
      <td class="py-2.5 px-3 font-bold">${typeof SHOP_LEVELS !== "undefined" ? SHOP_LEVELS[Math.max(Number(f.shopLv) || 0, [...SHOP_LEVELS.keys()].reverse().find(i => (Number(f.pop) || 0) >= SHOP_LEVELS[i].need) || 0)].name : ""}<div class="text-[11px] text-slate-500">人氣 ${Number(f.pop) || 0}・家鄉幣 ${Number(f.homeTotal) || 0}</div></td>
      <td class="py-2.5 px-3 font-bold">${a} 題</td>
      <td class="py-2.5 px-3 font-black ${acc >= 80 ? "text-emerald-600" : (acc >= 60 ? "text-amber-600" : "text-slate-500")}">${a ? acc + "%" : "—"}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${worst ? `${foodTypeName(worst[0])}（${worst[1]}）` : "—"}</td>
    </tr>`;
  });
  document.getElementById("fdCheckAll").checked = false;
  document.getElementById("fdStatPlayers").textContent = `${players} 人`;
  document.getElementById("fdStatAcc").textContent = `${sumA ? Math.round(sumC / sumA * 100) : 0}%`;
  document.getElementById("fdStatSubj").textContent = sumA ? `${zhWrong}／${mWrong} 題` : "—";
  document.getElementById("fdStatDraws").textContent = `${draws} 次`;
  document.getElementById("fdTableBody").innerHTML = rows.join("") || `<tr><td colspan="12" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
  const types = Object.entries(wrongT).sort((x, y) => y[1] - x[1]);
  const max = types.length ? types[0][1] : 1;
  document.getElementById("fdWrongTypes").innerHTML = types.length ? types.map(([k, n]) => `
    <div class="flex items-center gap-3"><span class="w-44 text-sm font-bold">${foodTypeName(k)}</span>
      <div class="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${k.startsWith("z_") ? "bg-emerald-400" : "bg-sky-400"}" style="width:${n / max * 100}%"></div></div>
      <span class="w-14 text-right text-sm font-black text-rose-600">${n} 次</span></div>`).join("")
    : `<p class="text-slate-400 text-sm">還沒有人答錯過。</p>`;
}
async function setFoodOpen(id, value, selectEl) {
  const n = Number(value) ? 1 : 0;
  try {
    await saveStudentFields(id, { foodOpen: n });
    const s = cachedAllStudents.find(x => x.id === id);
    if (s) s.foodOpen = n;
    if (selectEl) selectEl.className = "border-2 rounded-lg px-1.5 py-1 font-bold text-xs " + (n ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500");
  } catch (e) { reportError("儲存開放設定", e); refreshTeacherData(); }
}
const fdCheckedIds = () => [...document.querySelectorAll(".fdChk:checked")].map(c => c.value);
function checkFoodRange() {
  const from = document.getElementById("fdRangeFrom").value.trim();
  const to = document.getElementById("fdRangeTo").value.trim() || from;
  if (!from) { alert("請輸入座號，例如 50101"); return; }
  let n = 0;
  document.querySelectorAll(".fdChk").forEach(c => {
    const hit = c.value >= from && c.value <= to && c.value.length === from.length;
    c.checked = hit; if (hit) n += 1;
  });
  document.getElementById("fdBulkMsg").textContent = `已勾選 ${n} 位`;
}
async function applyFoodOpenBulk() {
  const ids = fdCheckedIds();
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = Number(document.getElementById("fdBulkOpen").value) ? 1 : 0;
  const msg = document.getElementById("fdBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) await saveStudentFields(id, { foodOpen: n });
    await refreshTeacherData();
    document.getElementById("fdBulkMsg").textContent = `已更新 ${ids.length} 位`;
  } catch (e) { reportError("儲存開放設定", e); msg.textContent = ""; }
}
async function resetFoodProgress() {
  const ids = fdCheckedIds();
  if (!ids.length) { alert("請先勾選要重置的同學"); return; }
  const names = ids.map(id => (cachedAllStudents.find(s => s.id === id) || {}).name || id).join("、");
  if (!confirm(`確定要重置這 ${ids.length} 位同學的美食街進度嗎？\n${names}\n\n會清空：食材、發現的食譜、做好的料理、餐廳（人氣、家鄉幣、裝潢）、扭蛋與答題紀錄。已經換到的金幣不會動。\n開放設定會保留。這個動作不能復原。`)) return;
  const msg = document.getElementById("fdBulkMsg");
  msg.textContent = "重置中…";
  try {
    for (const id of ids) await saveStudentFields(id, { food: null });
    await refreshTeacherData();
    document.getElementById("fdBulkMsg").textContent = `已重置 ${ids.length} 位`;
  } catch (e) { reportError("重置進度", e); msg.textContent = ""; }
}
async function giveCoinsBulkFood() {
  const ids = fdCheckedIds();
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = parseInt(document.getElementById("fdCoinAmount").value, 10);
  if (!Number.isFinite(n) || n === 0) { alert("請輸入金幣數量，例如 10（要扣金幣就輸入 -10）"); return; }
  if (!confirm(`確定要幫 ${ids.length} 位同學每人${n > 0 ? "加" : "扣"} ${Math.abs(n)} 金幣嗎？`)) return;
  const msg = document.getElementById("fdBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) {
      const s = cachedAllStudents.find(x => x.id === id);
      const delta = n < 0 && s ? Math.max(n, -(s.coins || 0)) : n;
      if (delta) await addCoinsToStudent(id, delta);
    }
    await refreshTeacherData();
    document.getElementById("fdBulkMsg").textContent = `已${n > 0 ? "加" : "扣"}金幣給 ${ids.length} 位`;
  } catch (e) { reportError("調整金幣", e); msg.textContent = ""; }
}


/* =========================================================
   PvP 競技場
   ========================================================= */
const PVP_NEED_T = ["g9", "g8", "g7"];
function pvpPoolCount(g) {
  g = g || {};
  const b = g.beaten || {}, c = g.caught || {};
  return Object.keys(b).filter(k => b[k]).length + Object.keys(c).filter(k => (Number(c[k]) || 0) > 0).length;
}
function renderPvpTeacher(list) {
  let elig = 0, fair = 0, ans = 0, cor = 0, coins = 0;
  const rows = list.map(s => {
    const p = s.pvp || {}, g = s.gaudi || {};
    const ok = PVP_NEED_T.every(id => g.beaten && g.beaten[id]);
    const n = k => Number(p[k]) || 0;
    const isTest = isTestAccount(s.id);
    if (!isTest) { if (ok) elig += 1; fair += n("fw") + n("fl") + n("fd"); ans += n("ans"); cor += n("cor"); coins += n("coins"); }
    const rec = (w, l, d) => `${n(w)} 勝 ${n(l)} 敗${n(d) ? ` ${n(d)} 平` : ""}`;
    return `<tr class="hover:bg-slate-50 ${isPvpOpen(s) ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="pvChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3">${openSelectHtml("pvpOpen", s.id, isPvpOpen(s))}</td>
      <td class="py-2.5 px-3 font-bold ${ok ? "text-emerald-600" : "text-slate-400"}">${ok ? "可以" : "還沒打完巴特羅之家"}</td>
      <td class="py-2.5 px-3 font-bold">${pvpPoolCount(g)} 隻</td>
      <td class="py-2.5 px-3 font-bold">${rec("fw", "fl", "fd")}${n("sk2") || n("sk3") ? `<div class="text-[11px] text-amber-600">服裝：${[n("sk2") ? "中級" : "", n("sk3") ? "高級" : ""].filter(Boolean).join("、")}</div>` : `<div class="text-[11px] text-slate-400">服裝進度：累積 ${Math.min(n("sw"), 5)}/5・連勝 ${Math.min(n("st"), 5)}/5</div>`}</td>
      <td class="py-2.5 px-3 font-bold">${rec("cw", "cl", "cd")}</td>
      <td class="py-2.5 px-3 font-bold text-amber-600">${n("coins")}</td>
      <td class="py-2.5 px-3 font-bold">${n("ans")} 次${n("ans") ? `・${Math.round(n("cor") / n("ans") * 100)}%` : ""}</td>
    </tr>`;
  });
  document.getElementById("pvStatElig").textContent = `${elig} 人`;
  document.getElementById("pvStatFair").textContent = `${Math.round(fair / 2)} 場`;
  document.getElementById("pvStatAcc").textContent = `${ans ? Math.round(cor / ans * 100) : 0}%`;
  document.getElementById("pvStatCoins").textContent = coins;
  document.getElementById("pvCheckAll").checked = false;
  document.getElementById("pvTableBody").innerHTML = rows.join("") || `<tr><td colspan="10" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
  migratePvpOpen(list);
}
// 舊版是「全班一個開關」：如果老師之前已經打開，第一次進新版教師端時，自動改成全班每位同學都開放
let pvpMigrated = false;
async function migratePvpOpen(list) {
  if (pvpMigrated || !currentTeacher || !isCloudMode || cloudError) return;
  pvpMigrated = true;
  try {
    const ref = db.collection(COLLECTION_NAME).doc("_pvpopen_" + currentTeacher.id);
    const snap = await ref.get();
    if (!snap.exists || !snap.data().open) return;
    if (list.some(x => x.pvpOpen !== undefined && x.pvpOpen !== null)) { await ref.set({ open: false, t: Date.now(), migrated: true }); return; }
    for (const x of list) await saveStudentFields(x.id, { pvpOpen: 1 });
    await ref.set({ open: false, t: Date.now(), migrated: true });
    await refreshTeacherData();
  } catch (e) { console.warn(e); }
}


/* =========================================================
   校園的魔法探險（期中複習）
   ========================================================= */
function renderCampusTeacher(list) {
  if (typeof CAMPUS_WILD === "undefined") return;
  const units = typeof CAMPUS_UNITS !== "undefined" ? CAMPUS_UNITS : {};
  let players = 0, ans = 0, cor = 0, wins = 0;
  const unitWrong = {};
  const rows = list.map(s => {
    const c = s.campus || {}, g = s.gaudi || {};
    const a = Number(c.answered) || 0, k = Number(c.correct) || 0;
    const caught = g.everCaught || {}, beaten = g.beaten || {};
    const dex = CAMPUS_WILD.filter(m => caught[m.id]).length + CAMPUS_GUARDIANS.filter(m => beaten[m.id]).length;
    const gN = CAMPUS_GUARDIANS.filter(m => beaten[m.id]).length;
    const w = Number(c.boss && c.boss.wins) || 0;
    const isTest = isTestAccount(s.id);
    if (!isTest) {
      if (a) players += 1;
      ans += a; cor += k; wins += w;
      Object.entries(c.wrongCounts || {}).forEach(([id, n]) => { const u = id.split("-")[0]; unitWrong[u] = (unitWrong[u] || 0) + (Number(n) || 0); });
    }
    const d = new Date(), todayKey = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const today = c.dayKey === todayKey ? Number(c.dayCoins) || 0 : 0;
    return `<tr class="hover:bg-slate-50 ${isCampusOpen(s) ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="cpChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3">${openSelectHtml("campusOpen", s.id, isCampusOpen(s))}</td>
      <td class="py-2.5 px-3 font-bold">${a} 題${a ? `・${Math.round(k / a * 100)}%` : ""}</td>
      <td class="py-2.5 px-3 font-bold">${dex} / ${CAMPUS_WILD.length + CAMPUS_GUARDIANS.length}</td>
      <td class="py-2.5 px-3 font-bold">${gN} / ${CAMPUS_GUARDIANS.length}</td>
      <td class="py-2.5 px-3 font-bold">${w} 次${beaten.gInf ? ' <span class="text-[11px] text-amber-600">已得到∞號</span>' : ""}</td>
      <td class="py-2.5 px-3 font-bold text-amber-600">${today}</td>
    </tr>`;
  });
  const $t = id => document.getElementById(id);
  if (!$t("cpTableBody")) return;
  $t("cpStatPlayers").textContent = `${players} 人`;
  $t("cpStatAcc").textContent = `${ans ? Math.round(cor / ans * 100) : 0}%`;
  $t("cpStatAns").textContent = `${ans} 題`;
  $t("cpStatBoss").textContent = `${wins} 次`;
  const top = Object.entries(unitWrong).sort((x, y) => y[1] - x[1]);
  $t("cpUnitWrong").innerHTML = top.length
    ? top.map(([u, n]) => `<span class="inline-block bg-rose-50 text-rose-700 border border-rose-200 rounded-lg px-2 py-1 text-xs font-bold mr-1 mb-1">${escapeHtml(units[u] || u)}：答錯 ${n} 次</span>`).join("")
    : `<span class="text-xs text-slate-400">還沒有答錯紀錄。</span>`;
  $t("cpCheckAll").checked = false;
  $t("cpTableBody").innerHTML = rows.join("") || `<tr><td colspan="9" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
}
/* ---------- 開放設定（校園的魔法探險、PvP 共用）：一位一位改，或勾選多位一起改 ---------- */
const OPEN_CLS = on => "border-2 rounded-lg px-1.5 py-1 font-bold text-xs " + (on ? "border-emerald-400 text-emerald-700" : "border-slate-300 text-slate-500");
function openSelectHtml(field, id, on) {
  return `<select onchange="setOpenField('${field}', '${escapeHtml(id)}', this.value, this)" class="${OPEN_CLS(on)}">
    <option value="0" ${on ? "" : "selected"}>不開放</option><option value="1" ${on ? "selected" : ""}>開放</option></select>`;
}
async function setOpenField(field, id, value, el) {
  const n = Number(value) ? 1 : 0;
  try {
    await saveStudentFields(id, { [field]: n });
    const s = cachedAllStudents.find(x => x.id === id);
    if (s) s[field] = n;
    if (el) el.className = OPEN_CLS(n);
  } catch (e) { reportError("儲存開放設定", e); refreshTeacherData(); }
}
function checkOpenRange(pre) {
  const from = document.getElementById(pre + "RangeFrom").value.trim();
  const to = document.getElementById(pre + "RangeTo").value.trim() || from;
  if (!from) { alert("請輸入座號，例如 50101"); return; }
  let n = 0;
  document.querySelectorAll("." + pre + "Chk").forEach(c => {
    const hit = c.value >= from && c.value <= to && c.value.length === from.length;
    c.checked = hit; if (hit) n += 1;
  });
  document.getElementById(pre + "BulkMsg").textContent = `已勾選 ${n} 位`;
}
async function applyOpenBulk(pre, field) {
  const ids = [...document.querySelectorAll("." + pre + "Chk:checked")].map(c => c.value);
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = Number(document.getElementById(pre + "BulkOpen").value) ? 1 : 0;
  const msg = document.getElementById(pre + "BulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) await saveStudentFields(id, { [field]: n });
    await refreshTeacherData();
    document.getElementById(pre + "BulkMsg").textContent = `已把 ${ids.length} 位設為${n ? "開放" : "不開放"}`;
  } catch (e) { reportError("儲存開放設定", e); msg.textContent = ""; }
}



/* =========================================================
   小小的力量
   全班的燈存在 _power_老師代號：c.座號（每人貢獻）、e.座號、d.座號、cfg（規則）、reset（重設時間）
   ========================================================= */
let POWER_CLS = null;
const powerDocId = () => "_power_" + currentTeacher.id;
async function loadPowerClassTeacher() {
  if (isCloudMode) {
    const doc = await withTimeout(db.collection(COLLECTION_NAME).doc(powerDocId()).get());
    POWER_CLS = doc.exists ? doc.data() : {};
  } else POWER_CLS = getLocalStore()[powerDocId()] || {};
  POWER_CLS = Object.assign({ c: {}, e: {}, d: {}, cfg: {}, reset: {} }, POWER_CLS);
  return POWER_CLS;
}
async function writePowerClass(data) {
  // data 的 key 可以是 "cfg"、"c.50101" 這種路徑
  if (isCloudMode) {
    const ref = db.collection(COLLECTION_NAME).doc(powerDocId());
    try { await withTimeout(ref.update(data)); }
    catch (e) {
      const obj = {};
      Object.entries(data).forEach(([k, v]) => { const ks = k.split("."); let o = obj; ks.slice(0, -1).forEach(x => { o = o[x] = o[x] || {}; }); o[ks[ks.length - 1]] = v; });
      await withTimeout(ref.set(obj, { merge: true }));
    }
  } else {
    const store = getLocalStore();
    const doc = store[powerDocId()] || (store[powerDocId()] = {});
    Object.entries(data).forEach(([k, v]) => { const ks = k.split("."); let o = doc; ks.slice(0, -1).forEach(x => { o = o[x] = o[x] || {}; }); o[ks[ks.length - 1]] = v; });
    saveLocalStore(store);
  }
}
function powerPoolSummary(list, test, cfg) {
  const ids = list.filter(s => isTestAccount(s.id) === test && (Number(s.powerOpen) || 0) > 0).map(s => s.id);
  const n = Math.max(1, ids.length);
  const give = id => Math.max(0, Math.min(cfg.cap, Number((POWER_CLS.c || {})[id]) || 0));
  const total = ids.reduce((a, id) => a + give(id), 0);
  const goal = cfg.per * n, spots = (typeof POWER_SPOTS !== "undefined" ? POWER_SPOTS.length : 10);
  const marks = Array.from({ length: spots }, (_, i) => Math.round(goal * (i + 1) / spots));
  const under = ids.filter(id => give(id) < cfg.min);
  let lit = 0;
  for (let i = 0; i < marks.length; i++) { if (total < marks[i]) break; if (i === marks.length - 1 && under.length) break; lit = i + 1; }
  return { ids, n: ids.length, total, goal, marks, under, lit };
}
async function renderPowerTeacher(list) {
  if (!document.getElementById("pwTableBody") || typeof POWER_DEFAULT_CFG === "undefined") return;
  try { await loadPowerClassTeacher(); } catch (e) { POWER_CLS = { c: {}, cfg: {}, reset: {} }; }
  const cfg = Object.assign({}, POWER_DEFAULT_CFG, POWER_CLS.cfg || {});
  const $t = id => document.getElementById(id);
  ["Gain", "Loss", "Per", "Cap", "Min"].forEach(k => { $t("pwCfg" + k).value = cfg[k.toLowerCase()]; });
  let players = 0, zA = 0, zC = 0, mA = 0, mC = 0;
  const today = (() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
  const rows = list.map(s => {
    const p = s.power || {}, isTest = isTestAccount(s.id), open = (Number(s.powerOpen) || 0) > 0;
    const za = Number(p.zhA) || 0, zc = Number(p.zhC) || 0, ma = Number(p.mA) || 0, mc = Number(p.mC) || 0;
    if (!isTest) { if (za + ma) players += 1; zA += za; zC += zc; mA += ma; mC += mc; }
    const lit = Object.keys(p.lit || {}).length;
    const give = Math.min(cfg.cap, Number((POWER_CLS.c || {})[s.id]) || 0);
    const dc = p.dayKey === today ? Number(p.dayCoins) || 0 : 0;
    const pct = (a, c) => a ? `${a} 題・${Math.round(c / a * 100)}%` : "—";
    return `<tr class="hover:bg-slate-50 ${open ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="pwChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3">${openSelectHtml("powerOpen", s.id, open)}</td>
      <td class="py-2.5 px-3 font-bold">${pct(za, zc)}</td>
      <td class="py-2.5 px-3 font-bold">${pct(ma, mc)}</td>
      <td class="py-2.5 px-3 font-bold">${lit} / 19</td>
      <td class="py-2.5 px-3 font-bold">${Number(p.fire) || 0}</td>
      <td class="py-2.5 px-3 font-bold ${give < cfg.min ? "text-rose-600" : "text-emerald-600"}">${give} 盞</td>
      <td class="py-2.5 px-3 font-bold text-amber-600">${dc}</td>
    </tr>`;
  });
  $t("pwStatPlayers").textContent = `${players} 人`;
  $t("pwStatAcc").textContent = `${zA ? Math.round(zC / zA * 100) : 0}%／${mA ? Math.round(mC / mA * 100) : 0}%`;
  $t("pwStatAns").textContent = `${zA + mA} 題`;
  const S = powerPoolSummary(list, false, cfg), T = powerPoolSummary(list, true, cfg);
  $t("pwStatLit").textContent = `${S.lit} / 10`;
  const poolHtml = (X, label) => `<p>開放的${label}：<b>${X.n}</b> 位・目前 <b>${X.total}</b> / ${X.goal} 盞燈・已點亮 <b>${X.lit}</b> / 10 站</p>
    <p class="mt-1">${X.lit < 10 ? `下一站還差 <b>${Math.max(0, X.marks[X.lit] - X.total)}</b> 盞` : "全部點亮了！"}</p>
    <p class="mt-1 ${X.under.length ? "text-rose-600" : "text-emerald-600"} font-bold">還沒達到最低貢獻（${cfg.min} 盞）：${X.under.length ? X.under.map(id => escapeHtml(id)).join("、") : "沒有，大家都達到了"}</p>`;
  $t("pwPoolS").innerHTML = poolHtml(S, "學生");
  $t("pwPoolT").innerHTML = T.n ? poolHtml(T, "測試帳號") : `<p class="text-slate-400">目前沒有開放給測試帳號。</p>`;
  $t("pwCheckAll").checked = false;
  $t("pwTableBody").innerHTML = rows.join("") || `<tr><td colspan="10" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
}
async function savePowerCfg() {
  const v = k => Math.max(0, Math.floor(Number(document.getElementById("pwCfg" + k).value) || 0));
  const cfg = { gain: Math.max(1, v("Gain")), loss: v("Loss"), per: Math.max(10, v("Per")), cap: Math.max(10, v("Cap")), min: v("Min") };
  if (cfg.cap < cfg.per) { alert("「每人上限」不能小於「每人目標」，不然全班不可能達到目標。"); return; }
  if (cfg.min > cfg.cap) { alert("「最低貢獻」不能大於「每人上限」。"); return; }
  try {
    await writePowerClass({ cfg });
    document.getElementById("pwCfgMsg").textContent = "已儲存";
    setTimeout(() => { document.getElementById("pwCfgMsg").textContent = ""; }, 2000);
    renderPowerTeacher(cachedAllStudents);
  } catch (e) { reportError("儲存規則", e); }
}
async function resetPowerPool(which) {
  const test = which === "t";
  if (!confirm(test ? "要重設測試帳號的全班進度嗎？測試帳號替全班點的燈會歸零。" : "要重設學生的全班進度嗎？\n每位學生替全班點的燈都會歸零，學校地圖會重新變暗（個人的世界地圖和火光不會改變）。")) return;
  try {
    await loadPowerClassTeacher();
    const data = { ["reset." + which]: Date.now() };
    Object.keys(POWER_CLS.c || {}).forEach(id => { if (isTestAccount(id) === test && ownsStudentId(id)) data["c." + id] = 0; });
    await writePowerClass(data);
    renderPowerTeacher(cachedAllStudents);
  } catch (e) { reportError("重設全班進度", e); }
}


/* =========================================================
   夥伴的成長
   ========================================================= */
function renderGrowTeacher(list) {
  if (!document.getElementById("grTableBody") || typeof GROW_MONS === "undefined") return;
  const $t = id => document.getElementById(id);
  let players = 0, ans = 0, cor = 0, ups = 0, beasts = 0;
  const rows = list.map(s => {
    const g = s.grow || {}, ga = s.gaudi || {}, lv = ga.lv || {}, caught = ga.caught || {}, ever = ga.everCaught || {};
    const isTest = isTestAccount(s.id), open = (Number(s.growOpen) || 0) > 0;
    const a = Number(g.ans) || 0, c = Number(g.cor) || 0, tries = Number(g.tries) || 0, up = Number(g.ups) || 0;
    const max3 = Object.keys(lv).filter(id => Number(lv[id]) >= 3 && ((Number(caught[id]) || 0) > 0 || (ga.beaten || {})[id])).length;
    const dex = GROW_MONS.filter(m => ever[m.id]).length;
    const bst = GROW_MONS.filter(m => m.kind === "beast" && (Number(caught[m.id]) || 0) > 0).map(m => { const st = Math.floor(Number(caught[m.id]) || 0) - 1; return st > 0 ? `${m.name}✦${st}` : m.name; });
    if (!isTest) { if (a || (Number(g.fused) || 0)) players += 1; ans += a; cor += c; ups += up; beasts += Number(g.beasts) || 0; }
    return `<tr class="hover:bg-slate-50 ${open ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="grChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3">${openSelectHtml("growOpen", s.id, open)}</td>
      <td class="py-2.5 px-3 font-bold">${tries ? `成功 ${up} / ${tries} 次` : "—"}</td>
      <td class="py-2.5 px-3 font-bold">${a ? `${a} 題・${Math.round(c / a * 100)}%` : "—"}</td>
      <td class="py-2.5 px-3 font-bold">${max3} 種</td>
      <td class="py-2.5 px-3 font-bold">${Number(g.fused) || 0} 次</td>
      <td class="py-2.5 px-3 font-bold">${Array.isArray(g.eggs) ? g.eggs.length : 0} 顆</td>
      <td class="py-2.5 px-3 font-bold">${dex} / ${GROW_PAIR_LIST.length + GROW_RAND_LIST.length + GROW_BEAST_TOTAL}</td>
      <td class="py-2.5 px-3 font-bold text-amber-600">${bst.length ? escapeHtml(bst.join("、")) : "—"}</td>
    </tr>`;
  });
  $t("grStatPlayers").textContent = `${players} 人`;
  $t("grStatAcc").textContent = `${ans ? Math.round(cor / ans * 100) : 0}%`;
  $t("grStatUps").textContent = `${ups} 次`;
  $t("grStatBeast").textContent = `${beasts} 隻`;
  $t("grCheckAll").checked = false;
  $t("grTableBody").innerHTML = rows.join("") || `<tr><td colspan="11" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
}


/* =========================================================
   帳號安全：放學後同一台裝置登入多個帳號 → 提醒老師；老師可以暫停帳號
   資料：_devlog_<老師>  L.<裝置>.<座號>.<日期>.<時分> = 1、D.<裝置> = 裝置種類、
         cfg = { start: "07:30", end: "16:30" }、ack.<裝置>_<日期> = 處理時間
   ========================================================= */
let SEC_LOG = null;
const secDocId = () => devLogDocId(currentTeacher.id);
async function loadSecTeacher(force) {
  if (!currentTeacher || !document.getElementById("tchPane_sec")) return;
  try {
    if (isCloudMode) {
      const doc = await withTimeout(db.collection(COLLECTION_NAME).doc(secDocId()).get());
      SEC_LOG = doc.exists ? doc.data() : {};
    } else SEC_LOG = getLocalStore()[secDocId()] || {};
  } catch (e) { reportError("讀取登入紀錄", e); SEC_LOG = {}; }
  SEC_LOG = Object.assign({ L: {}, D: {}, cfg: {}, ack: {} }, SEC_LOG);
  const cfg = secCfg();
  document.getElementById("secStart").value = cfg.start;
  document.getElementById("secEnd").value = cfg.end;
  renderSecTeacher();
}
function secCfg() {
  const c = (SEC_LOG && SEC_LOG.cfg) || {};
  return { start: /^\d\d:\d\d$/.test(c.start) ? c.start : "07:30", end: /^\d\d:\d\d$/.test(c.end) ? c.end : "16:30" };
}
async function saveSecCfg() {
  const start = document.getElementById("secStart").value, end = document.getElementById("secEnd").value;
  if (!start || !end || start >= end) { alert("請填正確的上課時間（開始要比結束早）。"); return; }
  try { await writeDocPaths(secDocId(), { cfg: { start, end } }); SEC_LOG.cfg = { start, end }; renderSecTeacher(); alert("已儲存上課時間。"); }
  catch (e) { reportError("儲存上課時間", e); }
}
// 這次登入在不在上課時間（星期一～五、上課時段內）
function secInSchool(day, hm) {
  const y = +day.slice(0, 4), m = +day.slice(4, 6) - 1, d = +day.slice(6, 8);
  const wd = new Date(Date.UTC(y, m, d)).getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const cfg = secCfg(), t = hm.slice(0, 2) + ":" + hm.slice(2, 4);
  return t >= cfg.start && t < cfg.end;
}
const secFmtDay = day => `${+day.slice(4, 6)}/${+day.slice(6, 8)}`;
const secFmtHm = hm => `${hm.slice(0, 2)}:${hm.slice(2, 4)}`;
function secStuName(id) { const s = cachedAllStudents.find(x => x.id === id); return s ? (s.name || "") : ""; }
// 找出要提醒的情形：同一台裝置、同一天、放學後登入 2 個以上（非測試）帳號
function secAlerts() {
  const out = [];
  Object.entries(SEC_LOG.L || {}).forEach(([dev, byStu]) => {
    const days = {};
    Object.entries(byStu || {}).forEach(([sid, byDay]) => {
      if (!ownsStudentId(sid) || isTestAccount(sid)) return;
      Object.entries(byDay || {}).forEach(([day, byHm]) => {
        const after = Object.keys(byHm || {}).filter(hm => !secInSchool(day, hm)).sort();
        if (after.length) (days[day] = days[day] || []).push({ id: sid, hms: after });
      });
    });
    Object.entries(days).forEach(([day, stus]) => {
      if (stus.length >= 2) out.push({ dev, day, stus, key: dev + "_" + day, done: !!(SEC_LOG.ack || {})[dev + "_" + day] });
    });
  });
  return out.sort((a, b) => b.day.localeCompare(a.day));
}
function renderSecTeacher() {
  if (!SEC_LOG) return;
  const all = secAlerts(), open = all.filter(a => !a.done);
  const showDone = document.getElementById("secShowDone").checked;
  const list = showDone ? all : open;
  // 通知：分頁上的紅點＋上方提醒
  const badge = document.getElementById("secBadge");
  badge.textContent = open.length;
  badge.classList.toggle("hidden", !open.length);
  const banner = document.getElementById("secAlertBanner");
  banner.classList.toggle("hidden", !open.length);
  if (open.length) document.getElementById("secAlertText").textContent = `⚠️ 有 ${open.length} 筆「放學後同一台裝置登入多個帳號」的紀錄還沒處理。`;
  document.getElementById("secAlertList").innerHTML = list.map(a => `
    <div class="p-4 rounded-2xl border-2 ${a.done ? "border-slate-200 bg-slate-50" : "border-rose-300 bg-rose-50"}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="font-black text-slate-800">${secFmtDay(a.day)}・${escapeHtml((SEC_LOG.D || {})[a.dev] || "裝置")} <span class="text-xs text-slate-400 font-bold">編號 ${escapeHtml(a.dev.slice(-6))}</span>${a.done ? ' <span class="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">已處理</span>' : ""}</div>
        <button onclick="ackSecAlert('${a.key}', ${a.done ? "false" : "true"})" class="bg-white border-2 border-slate-300 hover:bg-slate-100 font-bold text-xs px-3 py-1.5 rounded-xl">${a.done ? "改回未處理" : "標記已處理"}</button>
      </div>
      <div class="mt-2 space-y-1.5">${a.stus.map(s => {
        const stu = cachedAllStudents.find(x => x.id === s.id), locked = stu && isLocked(stu);
        return `<div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-black">${escapeHtml(s.id)} ${escapeHtml(secStuName(s.id))}</span>
          <span class="text-slate-500 font-bold">放學後登入：${s.hms.map(secFmtHm).join("、")}</span>
          ${locked ? '<span class="text-xs bg-rose-500 text-white px-2 py-0.5 rounded-full">暫停中</span>' : ""}
          <button onclick="setStudentLock('${s.id}', ${locked ? "false" : "true"})" class="${locked ? "bg-emerald-500 hover:bg-emerald-600" : "bg-rose-500 hover:bg-rose-600"} text-white font-bold text-xs px-3 py-1 rounded-lg">${locked ? "解除暫停" : "暫停帳號"}</button>
        </div>`;
      }).join("")}</div>
    </div>`).join("") || `<p class="text-center text-slate-400 font-bold py-6">${showDone ? "目前沒有任何紀錄。" : "目前沒有需要處理的紀錄 👍"}</p>`;
  // 暫停中的帳號
  const locked = cachedAllStudents.filter(isLocked);
  document.getElementById("secLockedList").innerHTML = locked.map(s => `
    <span class="inline-flex items-center gap-2 bg-rose-50 border-2 border-rose-300 rounded-xl px-3 py-1.5 text-sm font-bold">
      ${escapeHtml(s.id)} ${escapeHtml(s.name || "")}
      <button onclick="setStudentLock('${s.id}', false)" class="bg-emerald-500 hover:bg-emerald-600 text-white text-xs px-2 py-0.5 rounded-lg">解除</button>
    </span>`).join("") || `<span class="text-sm text-slate-400 font-bold">沒有暫停的帳號。</span>`;
  // 最近 14 天的裝置
  const since = twDayTime(Date.now() - 14 * 86400000).day;
  const rows = Object.entries(SEC_LOG.L || {}).map(([dev, byStu]) => {
    const items = Object.entries(byStu || {}).filter(([sid]) => ownsStudentId(sid)).map(([sid, byDay]) => {
      const days = Object.keys(byDay || {}).filter(d => d >= since).sort();
      return days.length ? { sid, days } : null;
    }).filter(Boolean);
    return items.length ? { dev, items } : null;
  }).filter(Boolean).sort((a, b) => b.items.length - a.items.length);
  document.getElementById("secDevBody").innerHTML = rows.map(r => `
    <tr class="${r.items.filter(i => !isTestAccount(i.sid)).length >= 2 ? "bg-amber-50" : ""}">
      <td class="py-2 px-3 font-bold whitespace-nowrap">${escapeHtml((SEC_LOG.D || {})[r.dev] || "裝置")}<div class="text-xs text-slate-400">編號 ${escapeHtml(r.dev.slice(-6))}</div></td>
      <td class="py-2 px-3">${r.items.map(i => `<span class="inline-block mr-3 mb-1"><b>${escapeHtml(i.sid)} ${escapeHtml(secStuName(i.sid))}</b>${isTestAccount(i.sid) ? '<span class="text-[10px] bg-slate-200 px-1 rounded ml-1">測試</span>' : ""} <span class="text-slate-500 text-xs">${i.days.map(secFmtDay).join("、")}</span></span>`).join("")}</td>
    </tr>`).join("") || `<tr><td colspan="2" class="py-6 text-center text-slate-400">最近 14 天沒有登入紀錄。</td></tr>`;
}
async function ackSecAlert(key, done) {
  try {
    await writeDocPaths(secDocId(), { [`ack.${key}`]: done ? Date.now() : 0 });
    SEC_LOG.ack = SEC_LOG.ack || {};
    if (done) SEC_LOG.ack[key] = Date.now(); else delete SEC_LOG.ack[key];
    renderSecTeacher();
  } catch (e) { reportError("更新處理狀態", e); }
}
async function setStudentLock(id, lock) {
  id = String(id || "").trim();
  if (!id) { alert("請輸入座號。"); return; }
  if (!ownsStudentId(id)) { alert("這個座號不是你班上的學生。"); return; }
  const stu = cachedAllStudents.find(s => s.id === id);
  if (!stu) { alert("找不到這個帳號。"); return; }
  if (lock && !confirm(`確定要暫停 ${id} ${stu.name || ""} 的帳號嗎？暫停後他不能登入任何遊戲，直到你解除。`)) return;
  try {
    await saveStudentFields(id, { locked: lock ? 1 : 0, lockedAt: lock ? Date.now() : 0 });
    stu.locked = lock ? 1 : 0;
    renderSecTeacher();
    const inp = document.getElementById("secLockId"); if (inp && lock) inp.value = "";
  } catch (e) { reportError(lock ? "暫停帳號" : "解除暫停", e); }
}


/* =========================================================
   鬧彆扭偵探工作坊：detectiveOpen = 開放到第幾案（0 = 不開放）
   ========================================================= */
function detOpenOptions(n) {
  return Array.from({ length: DET_CASES.length + 1 }, (_, k) => `<option value="${k}" ${k === n ? "selected" : ""}>${k ? `第 ${k} 案` : "不開放"}</option>`).join("");
}
function renderDetTeacher(list) {
  if (!document.getElementById("dtTableBody") || typeof DET_CASES === "undefined") return;
  const $t = id => document.getElementById(id);
  if (!$t("dtBulkOpen").options.length) $t("dtBulkOpen").innerHTML = detOpenOptions(DET_CASES.length);
  let players = 0, ans = 0, cor = 0, solved = 0, perfect = 0;
  const rows = list.map(s => {
    const d = s.detective || {}, done = d.done || {}, isTest = isTestAccount(s.id);
    const open = Math.max(0, Number(s.detectiveOpen) || 0);
    const a = Number(d.ans) || 0, c = Number(d.cor) || 0;
    const nDone = DET_CASES.filter(x => done[x.id]).length, nPerf = DET_CASES.filter(x => done[x.id] && done[x.id].perfect).length;
    const cur = d.cur && DET_CASES.find(x => x.id === d.cur.c);
    if (!isTest) { if (a || nDone) players += 1; ans += a; cor += c; solved += nDone; perfect += nPerf; }
    const dots = DET_CASES.map((x, k) => `<span title="案件 ${k + 1}：${escapeHtml(x.title)}" class="inline-flex w-6 h-6 mr-0.5 rounded-full text-[11px] font-black items-center justify-center ${done[x.id] ? (done[x.id].perfect ? "bg-amber-400 text-white" : "bg-emerald-500 text-white") : k < open ? "bg-slate-200 text-slate-500" : "bg-slate-50 text-slate-300 border border-slate-200"}">${k + 1}</span>`).join("");
    return `<tr class="hover:bg-slate-50 ${open ? "" : "bg-slate-50/60"}">
      <td class="py-2.5 px-3"><input type="checkbox" class="dtChk w-4 h-4" value="${escapeHtml(s.id)}" /></td>
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3"><select onchange="setDetOpen('${escapeHtml(s.id)}', this.value, this)" class="${OPEN_CLS(open > 0)}">${detOpenOptions(open)}</select></td>
      <td class="py-2.5 px-3 font-bold">${nDone} / ${DET_CASES.length}${nPerf ? ` <span class="text-amber-600">（完美 ${nPerf}）</span>` : ""}</td>
      <td class="py-2.5 px-3 font-bold">${cur ? `案件 ${DET_CASES.indexOf(cur) + 1}・${["蒐證", "鑑識", "工作坊"][d.cur.step] || ""}` : "—"}</td>
      <td class="py-2.5 px-3 font-bold">${a ? `${a} 次・${Math.round(c / a * 100)}%` : "—"}</td>
      <td class="py-2.5 px-3 whitespace-nowrap">${dots}</td>
    </tr>`;
  });
  $t("dtStatPlayers").textContent = `${players} 人`;
  $t("dtStatAcc").textContent = `${ans ? Math.round(cor / ans * 100) : 0}%`;
  $t("dtStatSolved").textContent = `${solved} 案`;
  $t("dtStatPerfect").textContent = `${perfect} 案`;
  $t("dtCheckAll").checked = false;
  $t("dtTableBody").innerHTML = rows.join("") || `<tr><td colspan="8" class="py-6 text-center text-slate-400">目前沒有學生。</td></tr>`;
}
async function setDetOpen(id, value, el) {
  const n = Math.max(0, Math.min(DET_CASES.length, Number(value) || 0));
  try {
    await saveStudentFields(id, { detectiveOpen: n });
    const s = cachedAllStudents.find(x => x.id === id);
    if (s) s.detectiveOpen = n;
    if (el) el.className = OPEN_CLS(n > 0);
  } catch (e) { reportError("儲存開放設定", e); refreshTeacherData(); }
}
async function applyDetBulk() {
  const ids = [...document.querySelectorAll(".dtChk:checked")].map(c => c.value);
  if (!ids.length) { alert("請先勾選同學"); return; }
  const n = Number(document.getElementById("dtBulkOpen").value) || 0;
  const msg = document.getElementById("dtBulkMsg");
  msg.textContent = "儲存中…";
  try {
    for (const id of ids) await saveStudentFields(id, { detectiveOpen: n });
    await refreshTeacherData();
    document.getElementById("dtBulkMsg").textContent = `已把 ${ids.length} 位設為${n ? `開放到第 ${n} 案` : "不開放"}`;
  } catch (e) { reportError("儲存開放設定", e); msg.textContent = ""; }
}

/* ---------------- 每週任務：每位同學各週的抽獎券 ---------------- */
function questAllWeeks() {
  const out = [];
  for (let t = QUEST_START; t < QUEST_END; t += 7 * 86400000) { const w = questWeekKey(t); if (!out.includes(w)) out.push(w); }
  const last = questWeekKey(QUEST_END - 1);
  if (!out.includes(last)) out.push(last);
  return out;
}
function renderQuestTeacher(list) {
  const $t = id => document.getElementById(id);
  if (!$t("qtTableBody")) return;
  const weeks = questAllWeeks(), now = Date.now();
  const cw = questActive(now) ? questWeekKey(now) : (now < QUEST_START ? weeks[0] : weeks[weeks.length - 1]);
  $t("qtStatWeek").textContent = now < QUEST_START ? "12/15 開始" : questWeekLabel(cw) + (now >= QUEST_END ? "（已結束）" : "");
  $t("qtHead").innerHTML = `<tr class="bg-slate-100 text-slate-700"><th class="py-2.5 px-3">座號</th><th class="py-2.5 px-3">姓名</th>
    <th class="py-2.5 px-3">本週任務（${questWeekLabel(cw)}）</th>
    <th class="py-2.5 px-3">本週開到的禮物</th>
    ${weeks.map(w => `<th class="py-2.5 px-3 text-center whitespace-nowrap ${w === cw ? "text-amber-700" : ""}">${questWeekLabel(w)}</th>`).join("")}</tr>`;
  let players = 0, tickets = 0, full = 0;
  $t("qtTableBody").innerHTML = list.map(s => {
    const isTest = isTestAccount(s.id);
    const hist = questTickets(s.wq);
    const cur = s.wq && s.wq.w === cw ? s.wq : null;
    const nCur = cur ? questDoneCount(cur) : 0;
    if (!isTest) { if (nCur) players += 1; tickets += nCur; if (nCur >= QUEST_POOL.length) full += 1; }
    const tasks = cur ? questList(cur).map(x => `<span title="${escapeHtml(x.game)}：${escapeHtml(x.t)}（${x.p}/${x.n}）" class="inline-flex w-7 h-7 mr-0.5 rounded-full text-sm items-center justify-center ${x.done ? "bg-amber-400" : "bg-slate-100"}">${x.icon}</span>`).join("")
      : `<span class="text-slate-400 font-bold">這週還沒打開遊戲</span>`;
    const gf = (typeof giftNorm === "function") ? giftNorm(s.gift) : null;
    const gifts = gf && gf.w === cw ? Object.keys(gf.op).map(i => GIFT_PRIZES[gf.op[i]]).filter(Boolean) : [];
    const giftCell = gifts.length ? gifts.map(P => `<span title="${escapeHtml(P.name)}" class="inline-block mr-0.5 text-lg">${P.icon}</span>`).join("")
      + `<div class="text-[11px] text-slate-500 font-bold">${gifts.length} 個${gf.inv.pend.length ? `・${gf.inv.pend.length} 張兌換券還沒選` : ""}</div>` : `<span class="text-slate-300 font-bold">—</span>`;
    return `<tr class="hover:bg-slate-50">
      <td class="py-2.5 px-3 font-black">${escapeHtml(s.id)}</td>
      <td class="py-2.5 px-3 font-bold text-slate-600 whitespace-nowrap">${escapeHtml(s.name)}${isTest ? ' <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">測試</span>' : ""}</td>
      <td class="py-2.5 px-3 whitespace-nowrap">${tasks}</td>
      <td class="py-2.5 px-3 min-w-[9rem]">${giftCell}</td>
      ${weeks.map(w => { const n = Number(hist[w]) || 0; return `<td class="py-2.5 px-3 text-center font-black ${n ? (w === cw ? "text-amber-600" : "text-slate-700") : "text-slate-300"}">${n} 項</td>`; }).join("")}
    </tr>`;
  }).join("");
  $t("qtStatPlayers").textContent = `${players} 人`;
  $t("qtStatTickets").textContent = `${tickets} 項`;
  $t("qtStatFull").textContent = `${full} 人`;
}

/* ---------------- 學生頭像（只有老師能改；avaOpts = 學生可以自己換的頭貼） ---------------- */
let AVA_LIST = [];
function renderAvaTeacher(list) {
  const grid = document.getElementById("avaGrid");
  if (!grid) return;
  AVA_LIST = list;
  grid.innerHTML = list.map(s => {
    const id = escapeHtml(s.id), opts = avaOptsOf(s);
    return `
    <div class="rounded-2xl border border-slate-200 p-3 text-center bg-white">
      <div class="mx-auto w-24 h-24 rounded-full overflow-hidden border-2 border-slate-300 bg-slate-50 flex items-center justify-center">
        ${s.avatar ? `<img src="${escapeHtml(s.avatar)}" alt="" class="w-full h-full object-cover"/>` : `<span class="text-3xl text-slate-300">🙂</span>`}</div>
      <p class="font-black text-sm mt-2">${id}</p>
      <p class="font-bold text-xs text-slate-500 truncate">${escapeHtml(s.name)}${isTestAccount(s.id) ? "（測試）" : ""}</p>
      <label class="mt-2 inline-block cursor-pointer bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-3 py-1.5 rounded-lg">
        ${s.avatar ? "上傳新的" : "上傳"}<input type="file" accept="image/*" class="hidden" onchange="uploadAvatar('${id}', this)"/></label>
      ${s.avatar ? `<button onclick="removeAvatar('${id}')" class="mt-2 ml-1 bg-white border border-slate-300 hover:bg-rose-50 text-rose-600 font-bold text-xs px-3 py-1.5 rounded-lg">拿下</button>` : ""}
      <div class="mt-3 pt-2 border-t border-slate-100 text-left">
        <p class="text-[11px] font-bold text-slate-500 mb-1">可以換的頭貼：${opts.length} 張</p>
        <div class="flex flex-wrap gap-1">${opts.map((x, i) => `<button type="button" title="${escapeHtml(avaLabel(x))}（點一下移除）" onclick="removeAvaOpt('${id}', ${i})"
          class="relative w-8 h-8 rounded-full overflow-hidden border-2 ${x === s.avatar ? "border-emerald-500" : "border-slate-200"} hover:border-rose-400 bg-white"><img src="${escapeHtml(x)}" alt="" class="w-full h-full object-cover" loading="lazy"/></button>`).join("")}</div>
      </div>
    </div>`;
  }).join("");
}
async function uploadAvatar(id, input) {
  const f = input.files && input.files[0];
  if (!f) return;
  const msg = document.getElementById("avaMsg");
  const fitEl = document.querySelector('input[name="avaFit"]:checked');
  try {
    msg.className = "text-sm font-bold text-slate-500 mt-3 min-h-[1.25rem]"; msg.textContent = "處理圖片中…";
    const data = await makeAvatarData(f, fitEl ? fitEl.value : "cover");
    const s = AVA_LIST.find(x => x.id === id);
    const opts = [data, ...avaOptsOf(s)];
    await saveStudentFields(id, { avatar: data, avaOpts: opts });
    if (s) { s.avatar = data; s.avaOpts = opts; }
    renderAvaTeacher(AVA_LIST);
    msg.className = "text-sm font-bold text-emerald-600 mt-3 min-h-[1.25rem]"; msg.textContent = `已換上 ${id} 的新頭像，也加進他可以換的頭貼（${Math.round(data.length / 1024)} KB）`;
  } catch (e) {
    msg.className = "text-sm font-bold text-rose-600 mt-3 min-h-[1.25rem]"; msg.textContent = "上傳失敗：" + (e && e.message || e);
  }
  input.value = "";
}
async function removeAvatar(id) {
  if (!confirm(`確定要拿下 ${id} 現在的頭像嗎？（可以換的頭貼不會刪掉，學生還能自己換回來）`)) return;
  try {
    await saveStudentFields(id, { avatar: "" });
    const s = AVA_LIST.find(x => x.id === id); if (s) s.avatar = "";
    renderAvaTeacher(AVA_LIST);
    document.getElementById("avaMsg").textContent = `已拿下 ${id} 的頭像`;
  } catch (e) { alert("拿下失敗：" + (e && e.message || e)); }
}
async function removeAvaOpt(id, i) {
  const s = AVA_LIST.find(x => x.id === id);
  const opts = avaOptsOf(s), src = opts[i];
  if (!src || !confirm(`要把「${avaLabel(src)}」從 ${id} 可以換的頭貼移除嗎？${src === s.avatar ? "\n（這是他現在用的頭像，頭像會保留到他換掉為止）" : ""}`)) return;
  opts.splice(i, 1);
  try {
    await saveStudentFields(id, { avaOpts: opts });
    s.avaOpts = opts;
    renderAvaTeacher(AVA_LIST);
    document.getElementById("avaMsg").textContent = `已從 ${id} 可以換的頭貼移除「${avaLabel(src)}」`;
  } catch (e) { alert("移除失敗：" + (e && e.message || e)); }
}

/* ---------------- 聖誕祝福樹：顯示目前掛了幾張卡片 ---------------- */
async function renderXmasTeacher() {
  const el = document.getElementById("xmasCount");
  if (!el || typeof xmasLoad !== "function") return;
  let tid = "";
  try { tid = sessionStorage.getItem("kz_teacher_id") || ""; } catch (e) {}
  try { const d = await xmasLoad(tid); el.textContent = `目前樹上有 ${Object.keys(d.cards || {}).length} 張卡片。`; }
  catch (e) { el.textContent = ""; }
}
