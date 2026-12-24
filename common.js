/* 所有頁面共用：資料庫連線、學生資料存取、登入狀態、金幣 */

let db = null;
let isCloudMode = false;
let cloudError = null;      // 雲端連線失敗時的錯誤
let dbReadyResolve;
const dbReady = new Promise(r => (dbReadyResolve = r)); // 初始化完成前，登入按鈕會先等待

// 把 Firebase 的英文錯誤翻成老師看得懂的中文說明
function explainFirebaseError(e) {
  const code = (e && (e.code || "")) + "";
  const msg = (e && e.message) || String(e);
  if (code.includes("permission-denied") || /permission/i.test(msg)) {
    return "Firestore 安全規則拒絕存取（permission-denied）。\n請到 Firebase 主控台 → Firestore Database → 規則，把規則改成允許讀寫此集合後按「發布」。";
  }
  if (code.includes("not-found-account") || /No document to update/i.test(msg)) {
    return "這個帳號已經被老師刪除了，請登出後找老師確認。";
  }
  if (code.includes("not-found-account") || /No document to update/i.test(msg)) {
    return "這個學生帳號已經被老師刪除了，請重新整理頁面或找老師。";
  }
  if (code.includes("not-found") || /database .* does not exist|NOT_FOUND/i.test(msg)) {
    return "這個 Firebase 專案還沒有建立 Firestore 資料庫。\n請到 Firebase 主控台 → Firestore Database → 建立資料庫。";
  }
  if (code.includes("unavailable") || code.includes("timeout") || /offline/i.test(msg)) {
    return "無法連上 Firebase 雲端（網路被擋或離線）。\n請確認網路正常；學校網路若有防火牆，請改用手機熱點測試。";
  }
  if (code.includes("failed-precondition")) {
    return "Firestore 尚未啟用或設定未完成：" + msg;
  }
  return "雲端資料庫錯誤：" + msg;
}

// 雲端操作超過時間沒有回應就視為失敗，避免畫面卡住不動
function withTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject({ code: "timeout", message: "連線逾時 (offline)" }), ms)
    )
  ]);
}

function setBadge(text, cls) {
  const badge = document.getElementById("syncBadge");
  badge.textContent = text;
  badge.className = "k-chip " + cls;
}

async function initDatabase() {
  const badge = document.getElementById("syncBadge");
  if (!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId)) {
    setupLocalFallback(badge);
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
    // 學校網路/防火牆常擋 WebChannel 串流，自動改用長輪詢較穩定
    try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (_) {}
    isCloudMode = true;
    setBadge("☁️ 雲端連線檢查中...", "bg-slate-100 text-slate-600");

    // 實際向伺服器讀一次，確認規則與資料庫都正常
    await withTimeout(db.collection(COLLECTION_NAME).limit(1).get({ source: "server" }));
    cloudError = null;
    setBadge("☁️ 雲端連線同步中", "bg-emerald-100 text-emerald-700");
  } catch (e) {
    console.error("Firebase 連線檢查失敗", e);
    cloudError = e;
    setBadge("⚠️ 雲端連線失敗（點我看原因）", "bg-rose-100 text-rose-700 cursor-pointer");
    badge.onclick = () => alert(explainFirebaseError(cloudError));
  }
}

// 讓舊資料或欄位不完整的學生資料也能正常使用（避免 undefined 造成當機）
function normalizeStudent(raw, id) {
  const base = createDefaultStudentObj(id || (raw && raw.id) || "");
  const s = Object.assign(base, raw || {});
  s.id = String(s.id || id).trim();
  // 舊帳號沒有這個欄位 → 代表還沒把重複公仔換成金幣
  s.dupCoinsConverted = !!(raw && raw.dupCoinsConverted === true);
  ["totalAnswered", "correctCount", "streakTowardBox", "availableBoxes", "shards", "lockUntil", "lockCount", "coins"].forEach(k => {
    s[k] = Number(s[k]) || 0;
  });
  if (!s.toys || typeof s.toys !== "object") s.toys = {};
  if (!Array.isArray(s.answeredIds)) s.answeredIds = [];
  if (!Array.isArray(s.recentLogs)) s.recentLogs = [];
  if (!Array.isArray(s.wrongTimes)) s.wrongTimes = [];
  s.pin = s.pin == null ? "" : String(s.pin).trim();
  s.rev = (s.rev && typeof s.rev === "object" && !Array.isArray(s.rev)) ? Object.assign({}, s.rev) : {};
  if (s.id && typeof AVA_CACHE !== "undefined") AVA_CACHE[s.id] = s.avatar || "";
  return s;
}

// 產生 4 位數隨機密碼（避開 0000、1234 這種太好猜的）
function generatePin() {
  const weak = ["0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999", "1234", "4321"];
  let p;
  do { p = String(Math.floor(Math.random() * 10000)).padStart(4, "0"); } while (weak.includes(p));
  return p;
}

function setupLocalFallback(badge) {
  isCloudMode = false;
  badge.textContent = "💻 本機測試模式 (未填Firebase金鑰)";
  badge.className = "k-chip bg-amber-100 text-amber-800";
}

function createDefaultStudentObj(id, name = "", pin = "") {
  return {
    id: String(id).trim(),
    name: name.trim() || `${String(id).slice(-2)}號同學`,
    pin: String(pin).trim(), // 學生登入密碼（空字串 = 不需密碼）
    totalAnswered: 0,
    correctCount: 0,
    streakTowardBox: 0, // 0, 1, 2 (滿3變0並+1盒)
    availableBoxes: 0,
    shards: 0,          // 0, 1, 2 (滿3自動觸發抽獎)
    toys: {},           // { reg_1: 2, hid_1: 1, ... }
    answeredIds: [],    // 已答對或已作答的題號陣列
    recentLogs: [],     // 最近 30 筆作答明細
    clearedNotified: false,
    coins: 0,           // 金幣：所有遊戲共用
    dupCoinsConverted: true, // 新帳號沒有舊的重複公仔，不需要補換金幣
    wrongTimes: [],     // 連續答錯的時間（答對就清空），用來判斷是否亂猜
    lockUntil: 0,       // 暫停作答到什麼時間（毫秒），重新整理也躲不掉
    lockCount: 0,       // 因亂猜被暫停的總次數（給老師參考）
    updatedAt: Date.now()
  };
}

// 確保預設班級 50101~50122 存在
/* =========================================================================
 * 網站設定（網站名稱、老師名單）：存在資料庫同一個集合裡的 _settings 這一筆
 * 老師密碼只存「雜湊值」，看得到資料庫也看不到原本的密碼
 * ========================================================================= */
const SETTINGS_DOC_ID = "_settings";
const LOCAL_SETTINGS_KEY = "kz_site_settings";
let SITE = null;

// SHA-256（自己寫的版本，任何瀏覽器、任何網址都能用）
function sha256Hex(str) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const bytes = Array.from(unescape(encodeURIComponent(str)), c => c.charCodeAt(0));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    const w = new Array(64);
    for (let i = 0; i < 16; i++) w[i] = (bytes[off+i*4] << 24) | (bytes[off+i*4+1] << 16) | (bytes[off+i*4+2] << 8) | bytes[off+i*4+3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = [h[0]+a, h[1]+b, h[2]+c, h[3]+d, h[4]+e, h[5]+f, h[6]+g, h[7]+hh].map(x => x | 0);
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
const hashPassword = pwd => sha256Hex("kz-game-site|" + String(pwd || "").trim());

function defaultSettings() {
  return {
    siteTitle: SITE_TITLE,
    adminHash: hashPassword(ADMIN_FIRST_PASSWORD),
    adminMustChange: true,
    teachers: [{
      id: "t1", name: FIRST_TEACHER.name, hash: hashPassword(FIRST_TEACHER.password), mustChange: true,
      prefixes: FIRST_TEACHER.prefixes.slice(), testFrom: FIRST_TEACHER.testFrom || ""
    }],
    updatedAt: Date.now()
  };
}

function normalizeSettings(raw) {
  const s = Object.assign(defaultSettings(), raw || {});
  if (!Array.isArray(s.teachers)) s.teachers = [];
  s.teachers = s.teachers.map(t => ({
    id: String(t.id), name: String(t.name || "老師"), hash: t.hash || "", mustChange: !!t.mustChange,
    prefixes: (Array.isArray(t.prefixes) ? t.prefixes : String(t.prefixes || "").split(/[,，\s]+/)).map(x => String(x).trim()).filter(Boolean),
    testFrom: String(t.testFrom || "").trim()
  }));
  return s;
}

async function loadSettings() {
  try {
    if (isCloudMode && !cloudError) {
      const ref = db.collection(COLLECTION_NAME).doc(SETTINGS_DOC_ID);
      const snap = await withTimeout(ref.get());
      if (snap.exists) SITE = normalizeSettings(snap.data());
      else { SITE = defaultSettings(); await withTimeout(ref.set(SITE)); }
    } else {
      const raw = JSON.parse(localStorage.getItem(LOCAL_SETTINGS_KEY) || "null");
      SITE = raw ? normalizeSettings(raw) : defaultSettings();
      if (!raw) localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(SITE));
    }
  } catch (e) {
    console.warn("讀取網站設定失敗，先用預設值：", e);
    SITE = defaultSettings();
  }
  return SITE;
}

async function saveSettings() {
  SITE.updatedAt = Date.now();
  if (isCloudMode) await withTimeout(db.collection(COLLECTION_NAME).doc(SETTINGS_DOC_ID).set(SITE));
  else localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(SITE));
}

// 這個座號屬於哪位老師（座號開頭最長的那個優先）
function teacherOfStudent(id) {
  if (!SITE) return null;
  id = String(id || "");
  let best = null, bestLen = 0;
  SITE.teachers.forEach(t => t.prefixes.forEach(p => {
    if (p && id.startsWith(p) && p.length > bestLen) { best = t; bestLen = p.length; }
  }));
  return best;
}
// 兩個學生是不是同一班（同一位老師）
function sameClass(idA, idB) {
  const a = teacherOfStudent(idA), b = teacherOfStudent(idB);
  return !!a && !!b && a.id === b.id;
}
const isSystemDocId = id => String(id || "").startsWith("_");

async function ensureDefaultClassExists() {
  const defaultIds = [];
  for (let i = 1; i <= 22; i++) {
    defaultIds.push("501" + String(i).padStart(2, "0"));
  }

  if (isCloudMode) {
    if (cloudError) return; // 連線失敗時不重複嘗試
    try {
      const snap = await withTimeout(db.collection(COLLECTION_NAME).limit(1).get());
      if (snap.empty) {
        const batch = db.batch();
        defaultIds.forEach(id => {
          const ref = db.collection(COLLECTION_NAME).doc(id);
          batch.set(ref, createDefaultStudentObj(id, "", generatePin()));
        });
        await withTimeout(batch.commit());
      }
    } catch (e) {
      console.warn("檢查預設班級時發生錯誤：", e);
    }
  } else {
    const store = getLocalStore();
    let changed = false;
    defaultIds.forEach(id => {
      if (!store[id]) {
        store[id] = createDefaultStudentObj(id, "", generatePin());
        changed = true;
      }
    });
    if (changed) saveLocalStore(store);
  }
}

function getLocalStore() {
  try {
    return JSON.parse(localStorage.getItem(COLLECTION_NAME) || "{}");
  } catch {
    return {};
  }
}

function saveLocalStore(data) {
  localStorage.setItem(COLLECTION_NAME, JSON.stringify(data));
}

async function fetchStudent(studentId) {
  if (isSystemDocId(studentId)) return null;
  if (isCloudMode) {
    const doc = await withTimeout(db.collection(COLLECTION_NAME).doc(studentId).get());
    return doc.exists ? normalizeStudent(doc.data(), doc.id) : null;
  } else {
    const store = getLocalStore();
    return store[studentId] ? normalizeStudent(store[studentId], studentId) : null;
  }
}

async function saveStudent(studentObj) {
  studentObj.updatedAt = Date.now();
  if (isCloudMode) {
    await withTimeout(db.collection(COLLECTION_NAME).doc(studentObj.id).set(studentObj, { merge: true }));
  } else {
    const store = getLocalStore();
    store[studentObj.id] = studentObj;
    saveLocalStore(store);
  }
}

// 學生端專用：只更新作答/抽獎進度，不會蓋掉老師剛改的姓名或密碼；
// 帳號若已被老師刪除，也不會被學生端「復活」
async function saveStudentProgress(studentObj, coinDelta = 0) {
  // 金幣是所有遊戲共用的，所以不直接覆蓋，而是用「加減多少」的方式寫入，
  // 避免兩個遊戲同時存檔時把對方的金幣蓋掉。
  const data = Object.assign({}, studentObj, { updatedAt: Date.now() });
  delete data.name;
  delete data.pin;
  delete data.id;
  delete data.coins;
  GAME_FIELDS.forEach(f => delete data[f]); // 其他遊戲的進度不歸這裡管，不要蓋掉
  TEACHER_ONLY_FIELDS.forEach(f => delete data[f]); // 老師設定的開放範圍，學生端不能改
  GUARD_FIELDS.forEach(f => delete data[f]);  // 版本號、登入代碼由存檔檢查自己管
  await guardedWrite(studentObj, ["main"], data, coinDelta);
}

// 每個遊戲各自存在學生資料裡的一個欄位（例如高第遊戲存在 gaudi）
const GAME_FIELDS = ["gaudi", "dress", "food", "pvp", "campus", "power", "grow", "detective", "wq", "avatar", "gift"];
const GUARD_FIELDS = ["rev", "sess"];

/* ---------- 防止舊資料蓋掉新資料＋只能在一個地方登入 ----------
   rev：每一格遊戲資料的版本號（main = 盲盒店那些放在最外層的資料）。每次存檔 +1。
     存檔前先讀最新的版本號，和「這個頁面讀進來時」的版本號比較；不一樣代表別的分頁或裝置改過，
     這次就不存，請學生重新整理（不會再用舊資料把新孵的神獸、新升的等級蓋掉）。
   sess：最後一次登入的代碼。學生在別的地方登入，代碼就換了，舊裝置存檔或切回畫面時會被登出。
     測試帳號不限制登入地點。 */
const SESS_KEY = "kz_sess";
function mySess() { try { return sessionStorage.getItem(SESS_KEY) || ""; } catch (e) { return ""; } }
function setMySess(t) { try { if (t) sessionStorage.setItem(SESS_KEY, t); else sessionStorage.removeItem(SESS_KEY); } catch (e) {} }
const sessKicked = (id, d) => !!d && !isTestAccount(id) && !!d.sess && d.sess !== mySess();
const revOf = (o, f) => Number(o && o.rev && o.rev[f]) || 0;
// 換用剛從資料庫讀到的某幾格資料時，版本號也要一起換
function adoptFields(stu, fresh, fields) {
  if (!stu.rev) stu.rev = {};
  fields.forEach(f => { stu[f] = fresh[f]; stu.rev[f] = revOf(fresh, f); });
}
const KICKED_MSG = "你的帳號已經在其他地方登入，這裡已經自動登出。\n\n如果不是你本人登入的，請告訴老師。";
const STALE_MSG = "你的遊戲資料在別的分頁或裝置更新過了，這一步沒有存檔。\n\n按「確定」後會重新整理，讀取最新的資料，請再做一次剛剛的動作。";
let GUARD_STOP = "";
function guardError(code) { const e = new Error(code === "kicked" ? KICKED_MSG : STALE_MSG); e.code = code; return e; }
function handleGuard(code) {
  if (GUARD_STOP) return;
  GUARD_STOP = code;
  alert(code === "kicked" ? KICKED_MSG : STALE_MSG);
  if (code === "kicked") { clearSessionStudent(); location.href = "index.html"; }
  else location.reload();
}
// 同一個頁面的存檔一個一個來，版本號才不會亂
let SAVE_CHAIN = Promise.resolve();
function queueSave(fn) { const p = SAVE_CHAIN.then(fn, fn); SAVE_CHAIN = p.catch(() => {}); return p; }
async function guardedWrite(stu, revKeys, data, coinDelta = 0) {
  if (GUARD_STOP) throw guardError(GUARD_STOP);
  return queueSave(async () => {
    if (!stu.rev) stu.rev = {};
    const why = d => {
      if (sessKicked(stu.id, d)) return "kicked";
      return revKeys.some(f => revOf(d, f) !== (Number(stu.rev[f]) || 0)) ? "stale-data" : "";
    };
    const next = {};
    revKeys.forEach(f => { next[f] = (Number(stu.rev[f]) || 0) + 1; });
    let bad = "";
    if (isCloudMode) {
      const ref = db.collection(COLLECTION_NAME).doc(stu.id);
      bad = await withTimeout(db.runTransaction(async tx => {
        const doc = await tx.get(ref);
        if (!doc.exists) throw { code: "not-found-account", message: "帳號已被刪除" };
        const w = why(doc.data());
        if (w) return w;
        const up = Object.assign({}, data, { updatedAt: Date.now() });
        revKeys.forEach(f => { up["rev." + f] = next[f]; });
        if (coinDelta) up.coins = firebase.firestore.FieldValue.increment(coinDelta);
        tx.update(ref, up);
        return "";
      }));
    } else {
      const store = getLocalStore();
      const d = store[stu.id];
      if (!d) throw { code: "not-found-account", message: "帳號已被刪除" };
      bad = why(d);
      if (!bad) {
        Object.assign(d, data, { updatedAt: Date.now() });
        d.rev = Object.assign({}, d.rev || {}, next);
        if (coinDelta) d.coins = (Number(d.coins) || 0) + coinDelta;
        saveLocalStore(store);
      }
    }
    if (bad) { handleGuard(bad); throw guardError(bad); }
    revKeys.forEach(f => { stu.rev[f] = next[f]; });
    if (coinDelta) stu.coins = (Number(stu.coins) || 0) + coinDelta;
  });
}
// 切回這個畫面時檢查：被別處登入就登出；資料在別處改過就重新整理（還沒動作前就換成新資料）
let GUARD_STU = null;
function watchGuard(stu) {
  GUARD_STU = stu;
  if (watchGuard.on) return;
  watchGuard.on = true;
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || !GUARD_STU || GUARD_STOP) return;
    if (getSessionStudentId() !== GUARD_STU.id) return;
    try {
      let d;
      if (isCloudMode) { const doc = await withTimeout(db.collection(COLLECTION_NAME).doc(GUARD_STU.id).get()); d = doc.exists ? doc.data() : null; }
      else d = getLocalStore()[GUARD_STU.id];
      if (!d) return;
      if (sessKicked(GUARD_STU.id, d)) { handleGuard("kicked"); return; }
      const mine = GUARD_STU.rev || {}, theirs = d.rev || {};
      const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)]);
      if ([...keys].some(k => revOf(d, k) !== (Number(mine[k]) || 0))) { GUARD_STOP = "stale-data"; location.reload(); }
    } catch (e) { /* 網路不穩就下次再檢查 */ }
  });
}
// 登入：換一個新的登入代碼（測試帳號不限制）
async function startStudentSession(stu) {
  if (isTestAccount(stu.id)) { setMySess(""); return; }
  const t = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  if (isCloudMode) await withTimeout(db.collection(COLLECTION_NAME).doc(stu.id).update({ sess: t }));
  else { const st = getLocalStore(); if (st[stu.id]) { st[stu.id].sess = t; saveLocalStore(st); } }
  setMySess(t);
  stu.sess = t;
}
// 只有老師能改的欄位：gaudiOpen = 高第遊戲開放到第幾棟（0 = 不能進入，1～4 = 開放到第幾棟）
const TEACHER_ONLY_FIELDS = ["gaudiOpen", "dressOpen", "foodOpen", "campusOpen", "pvpOpen", "powerOpen", "growOpen", "detectiveOpen", "locked", "lockedAt", "avaOpts"];
// avaOpts = 老師指定學生可以換的頭貼（圖片網址的陣列），學生只能從裡面選
// dressOpen = 換裝扭蛋開放幾台扭蛋機（0 = 不能玩）
// 測試帳號：每位老師可以設定「從哪個座號開始是測試帳號」，不列入排行榜和班級統計
function isTestAccount(id) {
  id = String(id || "");
  const t = teacherOfStudent(id);
  const from = t && t.testFrom;
  if (!from) return false;
  return id.length === from.length && id >= from;
}

// 教師端：增減金幣（雲端用 increment，不會蓋掉學生同時賺到的金幣）
async function addCoinsToStudent(studentId, delta) {
  if (isCloudMode) {
    await withTimeout(db.collection(COLLECTION_NAME).doc(studentId).update({
      coins: firebase.firestore.FieldValue.increment(delta), updatedAt: Date.now()
    }));
  } else {
    const store = getLocalStore();
    if (!store[studentId]) throw { code: "not-found-account", message: "帳號不存在" };
    store[studentId].coins = (store[studentId].coins || 0) + delta;
    store[studentId].updatedAt = Date.now();
    saveLocalStore(store);
  }
}

function getGaudiOpen(stu) {
  const n = Number(stu && stu.gaudiOpen);
  return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.floor(n))) : 0;
}

// 新遊戲專用：只寫入自己的那一格資料＋金幣增減，不會動到其他遊戲的進度
async function saveGameData(studentObj, field, coinDelta = 0) {
  await guardedWrite(studentObj, [field], { [field]: studentObj[field] }, coinDelta);
}

// 一次寫入好幾個遊戲欄位（校園的魔法探險：共用的夥伴在 gaudi、自己的紀錄在 campus）
async function saveGameFields(studentObj, fields, coinDelta = 0) {
  const data = {};
  fields.forEach(f => { data[f] = studentObj[f]; });
  await guardedWrite(studentObj, fields, data, coinDelta);
}

// 校園的魔法探險、PvP 競技場：老師在教師端一位一位（或勾選多位）設定開放（campusOpen、pvpOpen：1 = 開放）
const isCampusOpen = stu => (Number(stu && stu.campusOpen) || 0) > 0;
const isPvpOpen = stu => (Number(stu && stu.pvpOpen) || 0) > 0;
const isPowerOpen = stu => (Number(stu && stu.powerOpen) || 0) > 0;   // 小小的力量
const isGrowOpen = stu => (Number(stu && stu.growOpen) || 0) > 0;     // 夥伴的成長
const isDetectiveOpen = stu => (Number(stu && stu.detectiveOpen) || 0) > 0;   // 鬧彆扭偵探工作坊（數字 = 開放到第幾案）

// 教師端專用：只更新指定欄位（例如姓名、密碼），不會用舊資料蓋掉學生最新的作答進度
async function saveStudentFields(studentId, fields) {
  const data = Object.assign({}, fields, { updatedAt: Date.now() });
  // 老師改了學生的遊戲資料：版本號 +1，學生開著的舊頁面就不會把老師的修改蓋掉
  const touched = new Set();
  Object.keys(fields).forEach(k => {
    const top = k.split(".")[0];
    if (GAME_FIELDS.includes(top)) touched.add(top);
    else if (!TEACHER_ONLY_FIELDS.includes(top) && !GUARD_FIELDS.includes(top) && !["name", "pin", "updatedAt", "noticeSeen"].includes(top)) touched.add("main");
  });
  if (isCloudMode) {
    touched.forEach(f => { data["rev." + f] = firebase.firestore.FieldValue.increment(1); });
    await withTimeout(db.collection(COLLECTION_NAME).doc(studentId).update(data));
  } else {
    const store = getLocalStore();
    if (!store[studentId]) throw { code: "not-found-account", message: "帳號不存在" };
    Object.assign(store[studentId], data);
    const r = store[studentId].rev = Object.assign({}, store[studentId].rev || {});
    touched.forEach(f => { r[f] = (Number(r[f]) || 0) + 1; });
    saveLocalStore(store);
  }
}

// 顯示姓名前先跳脫特殊符號，避免名字裡的 < > 破壞畫面
function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function deleteStudentRecord(studentId) {
  if (isCloudMode) {
    await withTimeout(db.collection(COLLECTION_NAME).doc(studentId).delete());
  } else {
    const store = getLocalStore();
    delete store[studentId];
    saveLocalStore(store);
  }
}

// 一次寫入多位學生（雲端用 batch，比一筆一筆寫快很多）
async function saveStudentsBulk(list) {
  if (list.length === 0) return;
  if (isCloudMode) {
    for (let i = 0; i < list.length; i += 400) {
      const batch = db.batch();
      list.slice(i, i + 400).forEach(s => {
        s.updatedAt = Date.now();
        batch.set(db.collection(COLLECTION_NAME).doc(s.id), s, { merge: true });
      });
      await withTimeout(batch.commit());
    }
  } else {
    const store = getLocalStore();
    list.forEach(s => { s.updatedAt = Date.now(); store[s.id] = s; });
    saveLocalStore(store);
  }
}

async function fetchAllStudents() {
  let list;
  if (isCloudMode) {
    const snap = await withTimeout(db.collection(COLLECTION_NAME).get());
    list = [];
    snap.forEach(doc => { if (!isSystemDocId(doc.id)) list.push(normalizeStudent(doc.data(), doc.id)); });
  } else {
    const store = getLocalStore();
    list = Object.keys(store).filter(k => !isSystemDocId(k)).map(k => normalizeStudent(store[k], k));
  }
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

// 遇到雲端錯誤時統一顯示原因
function reportError(action, e) {
  if (e && (e.code === "kicked" || e.code === "stale-data")) return;   // 已經跳過提示了
  console.error(action + " 失敗：", e);
  alert(`${action}失敗！\n\n${explainFirebaseError(e)}`);
}

/**
 * =========================================================================
 * 4. 學生端狀態與核心遊戲邏輯
 * =========================================================================
 */

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

/* ---------- 帳號安全：登入裝置紀錄＋老師暫停帳號 ----------
   每台裝置第一次開網站時，在瀏覽器存一個隨機的裝置編號。
   學生登入時記下「哪台裝置、哪個帳號、哪天幾點」，寫在 _devlog_<老師> 這份資料裡。
   教師端會找出「放學後同一台裝置登入 2 個以上帳號」的情形提醒老師。測試帳號不記錄。 */
const DEVICE_KEY = "kz_dev";
function deviceId() {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d || !/^d[a-z0-9]{8,}$/.test(d)) {
      d = "d" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
      localStorage.setItem(DEVICE_KEY, d);
    }
    return d;
  } catch (e) { return ""; }
}
const isLocked = stu => (Number(stu && stu.locked) || 0) > 0;
const devLogDocId = teacherId => "_devlog_" + teacherId;
function shortUA() {
  const u = navigator.userAgent || "";
  if (/iPad|Macintosh.*Mobile|Macintosh.*Safari.*Version/.test(u) && navigator.maxTouchPoints > 1) return "iPad";
  if (/iPhone/.test(u)) return "iPhone";
  if (/Android/.test(u)) return /Mobile/.test(u) ? "Android 手機" : "Android 平板";
  if (/CrOS/.test(u)) return "Chromebook";
  if (/Windows/.test(u)) return "Windows 電腦";
  if (/Macintosh/.test(u)) return "Mac 電腦";
  if (/Linux/.test(u)) return "Linux 電腦";
  return "其他裝置";
}
// 台灣時間的日期（20261208）和時間（1532）
function twDayTime(ts) {
  const d = new Date(ts + 8 * 3600 * 1000);
  const p = n => String(n).padStart(2, "0");
  return { day: "" + d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()), hm: p(d.getUTCHours()) + p(d.getUTCMinutes()) };
}
// 寫入 "a.b.c" 這種路徑（雲端用 update，資料還不存在時改用 merge）
async function writeDocPaths(docId, data) {
  const toObj = (target) => { Object.entries(data).forEach(([k, v]) => { const ks = k.split("."); let o = target; ks.slice(0, -1).forEach(x => { o = o[x] = (o[x] && typeof o[x] === "object") ? o[x] : {}; }); o[ks[ks.length - 1]] = v; }); return target; };
  if (isCloudMode) {
    const ref = db.collection(COLLECTION_NAME).doc(docId);
    try { await withTimeout(ref.update(data)); }
    catch (e) { await withTimeout(ref.set(toObj({}), { merge: true })); }
  } else {
    const store = getLocalStore();
    store[docId] = toObj(store[docId] || {});
    saveLocalStore(store);
  }
}
async function recordLogin(stu) {
  try {
    if (!stu || isTestAccount(stu.id)) return;
    const t = teacherOfStudent(stu.id), dev = deviceId();
    if (!t || !dev) return;
    const { day, hm } = twDayTime(Date.now());
    await writeDocPaths(devLogDocId(t.id), { [`L.${dev}.${stu.id}.${day}.${hm}`]: 1, [`D.${dev}`]: shortUA() });
  } catch (e) { console.warn("登入紀錄寫入失敗", e); }
}
const LOCKED_MSG = "你的帳號暫停使用中，請於上課日找老師解鎖。";

/* ---------- 遊戲開放時間：每天 06:30～22:30（台灣時間），測試帳號不受限制 ---------- */
const PLAY_START = "0630", PLAY_END = "2230";
const PLAY_HOURS_MSG = "現在不是遊戲開放時間喔！\n遊戲開放時間：每天 6:30～22:30，先好好休息吧 😴";
const inPlayHours = () => { const hm = twDayTime(Date.now()).hm; return hm >= PLAY_START && hm < PLAY_END; };
const outOfPlayHours = stu => !!stu && !isTestAccount(stu.id) && !inPlayHours();
// 遊戲中每 30 秒檢查一次，到了 22:30 就請學生下線（onClose 可以先存檔）
let playWatchTimer = null;
function startPlayHoursWatch(stu, onClose) {
  if (!stu || isTestAccount(stu.id) || playWatchTimer) return;
  playWatchTimer = setInterval(async () => {
    if (inPlayHours()) return;
    clearInterval(playWatchTimer);
    try { if (onClose) await onClose(); } catch (e) {}
    clearSessionStudent();
    alert("時間到了！今天的遊戲時間結束囉，明天 6:30 再來玩 👋");
    location.href = "index.html";
  }, 30000);
}

/* ---------- 給學生的公告：新公告登入後跳出一次；首頁「📢 公告」可以隨時再看全部 ---------- */
// 新公告加在最前面，id 不要重複
const NOTICES = [
  { id: "n20261215", date: "12/15", title: "🎁 聖誕禮物盒開張！", html: `
    <p>每週任務改成<b>當場開禮物</b>啦！</p>
    <ul class="list-disc pl-6 mt-3 space-y-1.5">
      <li>每個人每週都有 <b>20 個禮物盒</b>，每個人的獎品位置都不一樣。</li>
      <li>每<b>完成 1 項每週任務</b>，禮物盒就會跳出來，選一個打開！（一週最多 7 項任務）</li>
      <li>開過的盒子這週不能再開，<b>每週一 00:00</b> 換成全新的 20 個盒子。</li>
    </ul>
    <p class="mt-3 font-bold">禮物裡有：🐉 四大神獸蛋、✨ 十二星座神獸蛋、🎫 特殊角色四選一、🎄 聖誕造型六選一、💰 100～500 金幣、🪔 傳說薰香、🎒 高級書包、🍀 神獸蛋 55% 券、⏰ 孵化完成券、⬆️ 夥伴直升券、🔁 再開一次！</p>
    <p class="mt-3">個個有獎，快去完成任務吧！🎄</p>` },
  { id: "n20261214", date: "12/14", title: "🥚 神獸蛋機率調整", html: `
    <p>因為大家的努力，上禮拜以前的作業都已經繳交了！👏</p>
    <p class="mt-3">不過今天還是有部分同學沒有交作業，所以這次只能把<b>神獸蛋的機率微調到 <span class="text-[#E0457B]">5%</span></b>（使用機率提升器是 25%）。</p>
    <p class="mt-3">請大家繼續加油，說不定哪一天機率還會再提升喔！</p>
    <p class="mt-4 p-3 rounded-xl bg-[#FFF6D6] border-2 border-[#1E2A33]/20">📋 <b>每週任務</b>從 12/15 開始到 1/3！每完成一項任務就能馬上打開 1 個聖誕禮物，一週最多 7 個，個個有獎。任務在首頁的「📋 本週任務」查看，每週一 00:00 換新任務。</p>` },
  { id: "n20261212", date: "12/12", title: "🎄 下週活動預告", html: `
    <p>聖誕節快到了！同時也要恭喜全班同學，<b>作業大部分都完成了</b>（可能還有零星幾頁，沒關係，慢慢補完就好）👏</p>
    <p class="mt-3">所以<b>下週開始</b>會有<span class="text-[#E0457B]">聖誕節相關的活動任務</span>，完成任務就能獲得隨機獎勵：</p>
    <p class="mt-2 text-lg">🧪 道具　💰 金幣　🥚 神獸蛋</p>
    <p class="mt-2">獎品應有盡有！！！敬請期待 🎁</p>` },
  { id: "n20261208", date: "12/8", title: "📢 重要公告", html: `
    <ol class="space-y-2 list-decimal pl-6">
      <li>為讓大家有充足的休息時間，遊戲開放時間為：<span class="text-[#E0457B]">6:30～22:30</span></li>
      <li>不要請別人幫忙打遊戲，老師發現可疑登入會直接將帳號鎖起來，請於上課日找老師解鎖。</li>
    </ol>` }
];
const NOTICE_ID = NOTICES[0].id;
function noticeSeenList(stu) {
  const seen = new Set();
  if (stu && stu.noticeSeen) seen.add(stu.noticeSeen);
  try { (localStorage.getItem("kz_notice_" + (stu && stu.id)) || "").split(",").forEach(x => x && seen.add(x)); } catch (e) {}
  return seen;
}
function openNoticeModal(list, onClose) {
  if (document.getElementById("noticeModal")) return;
  const wrap = document.createElement("div");
  wrap.id = "noticeModal";
  wrap.className = "fixed inset-0 z-[70] k-overlay flex items-center justify-center p-4";
  wrap.innerHTML = `<div class="k-modal max-w-lg w-full p-6 max-h-[85vh] overflow-y-auto">
    ${list.map((n, i) => `<div class="${i ? "mt-5 pt-5 border-t-2 border-dashed border-[#1E2A33]/20" : ""}">
      <p class="k-display text-2xl">${n.title}<span class="text-sm font-bold text-[#5B6B78] ml-2">${n.date}</span></p>
      <div class="mt-3 font-bold text-[#1E2A33] leading-relaxed">${n.html}</div></div>`).join("")}
    <button type="button" id="noticeOk" class="k-btn k-btn--yellow w-full mt-5 text-lg py-3">我知道了</button></div>`;
  document.body.appendChild(wrap);
  document.getElementById("noticeOk").onclick = () => { wrap.remove(); if (onClose) onClose(); };
}
// 登入後：還沒看過的公告跳出來一次
function showNoticeOnce(stu) {
  if (!stu) return;
  const seen = noticeSeenList(stu);
  // 看過某一則，就代表比它舊的也都看過了
  const k = NOTICES.findIndex(n => seen.has(n.id));
  const unseen = k < 0 ? NOTICES : NOTICES.slice(0, k);
  if (!unseen.length) return;
  openNoticeModal(unseen, async () => {
    const all = NOTICES.map(n => n.id);
    try { localStorage.setItem("kz_notice_" + stu.id, all.join(",")); } catch (e) {}
    stu.noticeSeen = NOTICE_ID;
    try { await saveStudentFields(stu.id, { noticeSeen: NOTICE_ID }); } catch (e) { console.warn("公告已讀寫入失敗", e); }
  });
}
// 首頁「📢 公告」按鈕：看全部公告
function showNotices() { openNoticeModal(NOTICES); }

/* ---------- 每週任務（12/15～1/3，每週一 00:00 換新；每完成 1 項得 1 張抽獎券） ---------- */
const QUEST_START = Date.UTC(2026, 11, 14, 16, 0);   // 2026/12/15 00:00（台灣時間）
const QUEST_END = Date.UTC(2027, 0, 3, 16, 0);       // 2027/1/4 00:00（台灣時間）＝ 1/3 結束
// 每個遊戲 1 項任務；有兩個選項的，每位同學每週隨機抽一個
const QUEST_POOL = [
  { g: "campus", game: "校園的魔法探險", icon: "🏫", url: "campus.html", opts: [{ k: "campus_catch", n: 3, t: "收服 3 隻夥伴" }, { k: "campus_beat", n: 1, t: "打敗 1 隻守護精靈（重新挑戰也算）" }] },
  { g: "gaudi", game: "高第的魔法建築", icon: "🏛️", url: "gaudi.html", opts: [{ k: "gaudi_catch", n: 3, t: "收服 3 隻夥伴" }, { k: "gaudi_beat", n: 1, t: "打敗 1 隻守護精靈（重新挑戰也算）" }] },
  { g: "grow", game: "夥伴的成長", icon: "🥚", url: "grow.html", opts: [{ k: "grow_up", n: 2, t: "夥伴升等成功 2 次" }, { k: "grow_fuse", n: 1, t: "融合 1 次" }] },
  { g: "frac", game: "充滿分數的盲盒店", icon: "🎁", url: "fraction.html", opts: [{ k: "frac_box", n: 2, t: "打開 2 個盲盒" }, { k: "frac_streak", n: 5, t: "連續答對 5 題（答錯要重來）" }] },
  { g: "food", game: "對稱的美食街", icon: "🍱", url: "food.html", opts: [{ k: "food_draw", n: 3, t: "成功扭出食材 3 次" }, { k: "food_cook", n: 1, t: "做出 1 道料理（新的、舊的都可以）" }] },
  { g: "power", game: "小小的力量", icon: "🕯️", url: "power.html", opts: [{ k: "power_ok", n: 5, t: "答對 5 題，幫全班點亮 5 盞燈" }] },
  { g: "det", game: "鬧彆扭偵探工作坊", icon: "🕵️", url: "detective.html", opts: [{ k: "det_build", n: 1, t: "完成 1 次和好工作坊的場地設計" }] }
];
const QUEST_DAY = 86400000, QUEST_TZ = 8 * 3600000;
const questActive = (t = Date.now()) => t >= QUEST_START && t < QUEST_END;
// 這一週的代號＝該週星期一的日期（台灣時間），例如 2026-12-14
function questWeekKey(t = Date.now()) {
  const tw = t + QUEST_TZ, dow = (new Date(tw).getUTCDay() + 6) % 7;
  return new Date(tw - dow * QUEST_DAY).toISOString().slice(0, 10);
}
const questWeekEnd = w => Date.parse(w + "T00:00:00Z") - QUEST_TZ + 7 * QUEST_DAY;   // 下週一 00:00
function questWeekLabel(w) {
  const s = Date.parse(w + "T00:00:00Z"), a = Math.max(s, QUEST_START + QUEST_TZ), b = Math.min(s + 6 * QUEST_DAY, QUEST_END + QUEST_TZ - QUEST_DAY);
  const f = x => { const d = new Date(x); return (d.getUTCMonth() + 1) + "/" + d.getUTCDate(); };
  return f(a) + "～" + f(b);
}
const questDoneCount = wq => (wq && wq.d ? Object.keys(wq.d).length : 0);
// 確保是這一週的任務：換週就重新抽題，上一週的抽獎券數記到 h（歷史）
function questFresh(wq, t = Date.now()) {
  const w = questWeekKey(t);
  if (wq && wq.w === w && wq.pick) return wq;
  const h = Object.assign({}, (wq && wq.h) || {});
  if (wq && wq.w) h[wq.w] = questDoneCount(wq);
  const pick = {};
  QUEST_POOL.forEach(q => { pick[q.g] = q.opts.length > 1 ? Math.floor(Math.random() * q.opts.length) : 0; });
  return { w, pick, p: {}, d: {}, h };
}
// 這週的 7 項任務（含進度）
function questList(wq) {
  wq = wq || {};
  return QUEST_POOL.map(q => {
    const o = q.opts[(wq.pick && wq.pick[q.g]) || 0] || q.opts[0];
    const done = !!(wq.d && wq.d[o.k]);
    const p = done ? o.n : Math.min(o.n, Number(wq.p && wq.p[o.k]) || 0);
    return Object.assign({ g: q.g, game: q.game, icon: q.icon, url: q.url }, o, { p, done });
  });
}
// 各週抽獎券數（含這週）
function questTickets(wq) {
  const out = Object.assign({}, (wq && wq.h) || {});
  if (wq && wq.w) out[wq.w] = questDoneCount(wq);
  return out;
}
function questToast(html) {
  const el = document.createElement("div");
  el.className = "fixed left-1/2 -translate-x-1/2 bottom-6 z-[90] k-modal px-5 py-3 font-bold text-center";
  el.style.cssText = "background:#FFF6D6;max-width:92vw;transition:opacity .4s,transform .4s;transform:translate(-50%,20px);opacity:0";
  el.innerHTML = html;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = "1"; el.style.transform = "translate(-50%,0)"; });
  setTimeout(() => { el.style.opacity = "0"; setTimeout(() => el.remove(), 500); }, 4200);
}
// 遊戲裡發生了某件事：key = 任務代號；mode "add"（加 n）、"set"（設成 n，用在連續答對）
// 只會寫入 wq 這一格，而且用交易（transaction）讀最新的再寫，不會蓋掉其他頁面的進度
async function questEvent(stu, key, n = 1, mode = "add") {
  try {
    if (!stu || !stu.id || !questActive()) return;
    const mine = questList(questFresh(stu.wq)).find(x => x.k === key);
    if (!mine || mine.done) {
      if (stu.wq && stu.wq.w === questWeekKey()) return;   // 這週沒有這項任務，或已經完成
    }
    let finished = null;
    const apply = cur => {
      const wq = questFresh(cur);
      const it = questList(wq).find(x => x.k === key);
      if (!it || it.done) return { wq, changed: wq !== cur };
      const before = Number(wq.p[key]) || 0;
      const val = mode === "set" ? Math.max(0, n) : before + n;
      wq.p = Object.assign({}, wq.p, { [key]: val });
      if (val >= it.n) { wq.d = Object.assign({}, wq.d, { [key]: Date.now() }); finished = it; }
      return { wq, changed: val !== before || !!finished || wq !== cur };
    };
    let result;
    if (isCloudMode) {
      const ref = db.collection(COLLECTION_NAME).doc(stu.id);
      result = await withTimeout(db.runTransaction(async tx => {
        const doc = await tx.get(ref);
        if (!doc.exists) return null;
        const r = apply(doc.data().wq);
        if (r.changed) tx.update(ref, { wq: r.wq });
        return r;
      }));
    } else {
      const store = getLocalStore();
      if (!store[stu.id]) return;
      result = apply(store[stu.id].wq);
      if (result.changed) { store[stu.id].wq = result.wq; saveLocalStore(store); }
    }
    if (result) stu.wq = result.wq;
    if (finished) {
      const got = questDoneCount(stu.wq);
      questToast(`📋 每週任務完成：${escapeHtml(finished.game)}「${escapeHtml(finished.t)}」<br/>可以開 1 個聖誕禮物！（這週完成 ${got} 項）`);
      if (typeof giftAfterTicket === "function") giftAfterTicket(stu);
    }
  } catch (e) { console.warn("每週任務記錄失敗", e); }
}
// 盲盒店的「連續答對」：答對 +1、答錯歸零（只在這週有抽到這項、而且還沒完成時才記）
function questStreak(stu, ok) {
  if (!stu || !questActive()) return;
  const it = questList(questFresh(stu.wq)).find(x => x.k === "frac_streak");
  if (!it || it.done) return;
  const cur = Number(stu.wq && stu.wq.w === questWeekKey() && stu.wq.p && stu.wq.p.frac_streak) || 0;
  if (!ok && cur === 0) return;
  return questEvent(stu, "frac_streak", ok ? cur + 1 : 0, "set");
}
// 首頁：開啟時先把這週的任務抽好、存起來（換週也會在這裡重抽）
async function questEnsureWeek(stu) {
  if (!stu || !questActive()) return;
  if (stu.wq && stu.wq.w === questWeekKey() && stu.wq.pick) return;
  return questEvent(stu, "__init__", 0);
}

/* ---------- 學生頭像（只有老師能上傳；存在學生資料的 avatar 欄位，是壓縮過的小圖） ---------- */
const AVA_CACHE = {};      // 座號 → 圖片網址（"" = 確定沒有頭像）
const AVA_WAIT = {};
const AVA_COLORS = ["#FFC857", "#9DC8FF", "#FFB4A2", "#7FD3A7", "#C7B8F5", "#FFD9A0"];
function avaDefault(id, name) {
  const ch = escapeHtml(String(name || id || "?").trim().slice(0, 1) || "?");
  const c = AVA_COLORS[(Number(String(id).slice(-2)) || 0) % AVA_COLORS.length];
  return `<span class="k-ava k-ava--def" style="background:${c}">${ch}</span>`;
}
// 回傳頭像的 HTML；還不知道有沒有頭像的，先放預設圖，之後由 fillAvatars() 補上
function avatarHtml(id, name, extra = "") {
  id = String(id || "");
  const a = AVA_CACHE[id];
  if (a) return `<img class="k-ava ${extra}" src="${a}" alt="" loading="lazy"/>`;
  if (a === "" || !id) return avaDefault(id, name).replace('class="k-ava', `class="k-ava ${extra}`);
  return `<span data-ava="${escapeHtml(id)}" data-ava-name="${escapeHtml(name || "")}" data-ava-cls="${escapeHtml(extra)}">${avaDefault(id, name).replace('class="k-ava', `class="k-ava ${extra}`)}</span>`;
}
async function avaLoad(id) {
  if (id in AVA_CACHE) return AVA_CACHE[id];
  if (!AVA_WAIT[id]) AVA_WAIT[id] = fetchStudent(id).then(s => { AVA_CACHE[id] = (s && s.avatar) || ""; return AVA_CACHE[id]; }).catch(() => (AVA_CACHE[id] = ""));
  return AVA_WAIT[id];
}
async function fillAvatars(root = document) {
  const els = [...root.querySelectorAll("[data-ava]")];
  for (const el of els) {
    const a = await avaLoad(el.dataset.ava);
    if (a && el.isConnected) el.outerHTML = `<img class="k-ava ${el.dataset.avaCls || ""}" src="${a}" alt="" loading="lazy"/>`;
    else el.removeAttribute("data-ava");
  }
}
// 每個頁面上方的名牌旁邊：放自己的頭像（點一下：有老師指定的頭貼就能換，沒有就看大圖）
let AVA_ME = null;
function mountAvatar(stu) {
  if (!stu) return;
  AVA_ME = stu;
  AVA_CACHE[stu.id] = stu.avatar || "";
  const tag = document.querySelector(".k-nametag");
  if (!tag) return;
  let btn = document.getElementById("myAva");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "myAva";
    btn.className = "k-ava-btn";
    tag.parentNode.insertBefore(btn, tag);
    btn.onclick = () => (avaOptsOf(AVA_ME).length ? openAvatarPicker(AVA_ME) : openAvatarBig(btn.dataset.src));
  }
  const n = avaOptsOf(stu).length;
  btn.title = n ? "換頭貼" : "我的頭像";
  btn.classList.toggle("k-ava-btn--pick", n > 1);
  btn.dataset.src = stu.avatar || "";
  btn.innerHTML = (stu.avatar ? `<img class="k-ava k-ava--me" src="${escapeHtml(stu.avatar)}" alt="我的頭像"/>` : avaDefault(stu.id, stu.name).replace('class="k-ava', 'class="k-ava k-ava--me'))
    + (n > 1 ? '<span class="k-ava-swap" aria-hidden="true">⇄</span>' : "");
}
function openAvatarBig(src) {
  if (!src || document.getElementById("avaBig")) return;
  const w = document.createElement("div");
  w.id = "avaBig";
  w.className = "fixed inset-0 z-[80] k-overlay flex items-center justify-center p-4";
  w.innerHTML = `<div class="k-modal max-w-sm w-full p-6 text-center">
    <img src="${escapeHtml(src)}" alt="" style="width:100%;max-width:300px;aspect-ratio:1;object-fit:cover;border-radius:24px;border:3px solid #1E2A33;margin:0 auto;background:#fff"/>
    <p class="k-display text-2xl mt-4">🎁 老師送你的頭像</p>
    <button type="button" class="k-btn k-btn--yellow w-full mt-4 py-2.5">好</button></div>`;
  document.body.appendChild(w);
  w.querySelector("button").onclick = () => w.remove();
  w.onclick = e => { if (e.target === w) w.remove(); };
}

/* ---------- 換頭貼：只能選老師指定的（avaOpts） ---------- */
// 交換禮物的禮物圖（images/gifts/代號.webp）
const GIFT_AVA_NAMES = { a01: "拐杖糖", a02: "貓掌暖暖包", a03: "薑餅人餅乾", a05: "熱可可馬克杯", a06: "巧克力禮盒", a08: "雪花水晶球", a09: "麋鹿娃娃", a10: "星空小夜燈",
  b01: "水果橡皮擦", b02: "彩虹鉛筆", b03: "貓咪便利貼", b04: "閃亮貼紙包", b06: "紙膠帶組", c01: "迷你撲克牌", c02: "骰子寶盒", c03: "動物記憶翻牌", c04: "魔術方塊", c08: "圍棋組", c09: "500 片拼圖",
  d01: "一顆普通的石頭", d02: "校園空氣罐頭", d03: "王小正明信片", d04: "隱形帽子", d05: "王小正簽名照", d06: "尖叫雞", d07: "香蕉電話", d08: "王小正抱枕", d10: "王小正搖頭公仔", d12: "黃金王小正",
  e01: "一顆糖果", e02: "棉花糖", e03: "雞蛋糕", e04: "甜甜圈", e05: "珍珠奶茶", e11: "巧克力噴泉", f01: "神祕羽毛", f02: "幸運四葉草", f03: "會發光的小石頭", f04: "許願瓶", f08: "水晶球", f11: "龍蛋",
  g01: "小蝸牛", g02: "黃色小鴨", g03: "小金魚", g04: "倉鼠", g08: "柴犬", h01: "跳繩", h02: "飛盤", h05: "躲避球", h08: "滑板",
  i01: "王小正貼紙", i02: "王小正鑰匙圈", i06: "王小正 T 恤", i07: "王小正雨傘", i09: "王小正水晶球", i12: "鑽石王小正" };
const giftAvaSrc = id => `images/gifts/${id}.webp`;
const avaOkSrc = x => typeof x === "string" && (/^data:image\//.test(x) || /^images\/[\w\-\/]+\.(webp|png|jpe?g)$/.test(x));
function avaOptsOf(stu) {
  const a = stu && Array.isArray(stu.avaOpts) ? stu.avaOpts.filter(avaOkSrc) : [];
  return [...new Set(a)];
}
function avaLabel(src) {
  const m = /^images\/gifts\/(\w+)\.webp$/.exec(src || "");
  if (m) return GIFT_AVA_NAMES[m[1]] || "交換禮物";
  return /^data:/.test(src || "") ? "老師送的" : "頭貼";
}
function openAvatarPicker(stu) {
  if (!stu || document.getElementById("avaPick")) return;
  const opts = avaOptsOf(stu);
  let sel = opts.includes(stu.avatar) ? stu.avatar : "";
  const w = document.createElement("div");
  w.id = "avaPick";
  w.className = "fixed inset-0 z-[80] k-overlay flex items-center justify-center p-3";
  w.innerHTML = `<div class="k-modal k-avapick w-full p-5 sm:p-6">
    <div class="k-avapick__top">
      <div class="k-avapick__now" id="apNow"></div>
      <div class="min-w-0"><p class="k-display text-2xl">換頭貼</p>
        <p class="text-sm font-bold text-slate-500 mt-1" id="apName"></p></div>
    </div>
    <p class="text-xs font-bold text-slate-500 mt-4 mb-2">老師幫你準備的頭貼，還有你在交換禮物收到的禮物（共 ${opts.length} 張）</p>
    <div class="k-avapick__grid" id="apGrid">${opts.map((x, i) => `<button type="button" class="k-avapick__opt" data-i="${i}"><img src="${escapeHtml(x)}" alt="" loading="lazy"/><span>${escapeHtml(avaLabel(x))}</span></button>`).join("")}</div>
    <p class="text-sm font-bold text-rose-600 mt-2 min-h-[1.25rem]" id="apMsg"></p>
    <div class="flex gap-3 mt-1">
      <button type="button" class="k-btn flex-1 py-2.5" id="apNo">取消</button>
      <button type="button" class="k-btn k-btn--yellow flex-1 py-2.5" id="apOk">換上</button>
    </div></div>`;
  document.body.appendChild(w);
  const $p = id => w.querySelector("#" + id);
  const paint = () => {
    const cur = sel || stu.avatar || "";
    $p("apNow").innerHTML = cur ? `<img src="${escapeHtml(cur)}" alt=""/>` : avaDefault(stu.id, stu.name);
    $p("apName").textContent = sel ? (sel === stu.avatar ? "現在用的：" : "選好了：") + avaLabel(sel) : "點下面的圖片來選";
    w.querySelectorAll(".k-avapick__opt").forEach(b => {
      const on = opts[+b.dataset.i] === sel;
      b.classList.toggle("is-on", on);
      b.classList.toggle("is-cur", opts[+b.dataset.i] === stu.avatar);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $p("apOk").disabled = !sel || sel === stu.avatar;
  };
  paint();
  const close = () => w.remove();
  $p("apGrid").onclick = e => { const b = e.target.closest(".k-avapick__opt"); if (!b) return; sel = opts[+b.dataset.i]; $p("apMsg").textContent = ""; paint(); };
  $p("apNo").onclick = close;
  w.onclick = e => { if (e.target === w) close(); };
  $p("apOk").onclick = async () => {
    if (!sel || sel === stu.avatar || !avaOptsOf(stu).includes(sel)) return;
    const prev = stu.avatar;
    $p("apOk").disabled = true; $p("apOk").textContent = "存檔中…";
    stu.avatar = sel;
    try {
      await saveGameFields(stu, ["avatar"]);
      AVA_CACHE[stu.id] = sel;
      mountAvatar(stu);
      close();
    } catch (e) {
      stu.avatar = prev;
      if (e && (e.code === "kicked" || e.code === "stale-data")) { close(); handleGuard(e.code); return; }
      $p("apMsg").textContent = "沒有存成功，請檢查網路後再試一次。";
      $p("apOk").textContent = "換上"; paint();
    }
  };
}
// 教師端：把老師選的圖片縮成正方形小圖（fit = "cover" 裁切填滿；"contain" 完整放進、四周補白）
function makeAvatarData(file, fit = "cover", size = 192) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, size, size);
      const w = img.naturalWidth, h = img.naturalHeight;
      const k = fit === "contain" ? Math.min(size / w, size / h) : Math.max(size / w, size / h);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
      URL.revokeObjectURL(url);
      let q = 0.86, out = c.toDataURL("image/webp", q);
      if (!/^data:image\/webp/.test(out)) out = c.toDataURL("image/jpeg", q);
      while (out.length > 60000 && q > 0.4) { q -= 0.12; out = c.toDataURL(/webp/.test(out) ? "image/webp" : "image/jpeg", q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("讀不到這張圖片")); };
    img.src = url;
  });
}

/* ---------- 聖誕祝福樹：卡片存在 _xmas_老師代號 這份文件的 cards 裡（只有老師能掛） ---------- */
const XMAS_END = QUEST_END;   // 1/3 結束（首頁入口收起來）
const xmasDocId = tid => "_xmas_" + (tid || "x");
async function xmasLoad(tid) {
  let d = null;
  if (isCloudMode) {
    const doc = await withTimeout(db.collection(COLLECTION_NAME).doc(xmasDocId(tid)).get());
    d = doc.exists ? doc.data() : null;
  } else d = getLocalStore()[xmasDocId(tid)] || null;
  d = d || {};
  if (!d.cards || typeof d.cards !== "object") d.cards = {};
  return d;
}
async function xmasSaveCard(tid, cid, card) {
  const id = xmasDocId(tid);
  if (isCloudMode) {
    const ref = db.collection(COLLECTION_NAME).doc(id);
    try { await withTimeout(ref.update({ ["cards." + cid]: card })); }
    catch (e) {
      if (e && (e.code === "not-found" || /No document/i.test(e.message || ""))) await withTimeout(ref.set({ cards: { [cid]: card } }, { merge: true }));
      else throw e;
    }
  } else {
    const st = getLocalStore();
    st[id] = st[id] || { cards: {} };
    st[id].cards = st[id].cards || {};
    st[id].cards[cid] = card;
    saveLocalStore(st);
  }
}
async function xmasDeleteCard(tid, cid) {
  const id = xmasDocId(tid);
  if (isCloudMode) await withTimeout(db.collection(COLLECTION_NAME).doc(id).update({ ["cards." + cid]: firebase.firestore.FieldValue.delete() }));
  else { const st = getLocalStore(); if (st[id] && st[id].cards) { delete st[id].cards[cid]; saveLocalStore(st); } }
}

/* ---------- 登入狀態（同一個分頁內換遊戲不用重新登入） ---------- */
const SESSION_KEY = "kz_student_id";

function setSessionStudent(id) {
  try { sessionStorage.setItem(SESSION_KEY, id); } catch (e) {}
}
function getSessionStudentId() {
  try { return sessionStorage.getItem(SESSION_KEY) || ""; } catch (e) { return ""; }
}
function clearSessionStudent() {
  try { sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESS_KEY); } catch (e) {}
}

// 遊戲頁面用：取得目前登入的學生；沒有登入就回到首頁
async function loadSessionStudentOrRedirect() {
  await dbReady;
  const id = getSessionStudentId();
  if (!id) {
    location.href = "index.html";
    return null;
  }
  try {
    if (isCloudMode && cloudError) throw cloudError;
    const stu = await fetchStudent(id);
    if (!stu) {
      clearSessionStudent();
      alert("找不到你的帳號，請重新登入。");
      location.href = "index.html";
      return null;
    }
    if (isLocked(stu)) {
      clearSessionStudent();
      alert(LOCKED_MSG);
      location.href = "index.html";
      return null;
    }
    if (outOfPlayHours(stu)) {
      clearSessionStudent();
      alert(PLAY_HOURS_MSG);
      location.href = "index.html";
      return null;
    }
    if (sessKicked(stu.id, stu)) {
      clearSessionStudent();
      alert(KICKED_MSG);
      location.href = "index.html";
      return null;
    }
    watchGuard(stu);
    startPlayHoursWatch(stu);
    setTimeout(() => mountAvatar(stu), 0);
    return stu;
  } catch (e) {
    reportError("讀取學生資料", e);
    return null;
  }
}

/* ---------- 頁面載入：先連資料庫，再交給各頁面的 onPageReady ---------- */
function applySiteTitle() {
  const title = (SITE && SITE.siteTitle) || SITE_TITLE;
  document.querySelectorAll(".jsSiteTitle").forEach(el => (el.textContent = title));
  if (document.body && document.body.dataset.titleFromSite === "1") document.title = title;
}

window.addEventListener("DOMContentLoaded", async () => {
  applySiteTitle();
  try {
    await initDatabase();
    await ensureDefaultClassExists();   // 要在建立 _settings 之前檢查「資料庫是不是空的」
    await loadSettings();
    applySiteTitle();
  } finally {
    dbReadyResolve();
  }
  if (typeof window.onPageReady === "function") window.onPageReady();
});
