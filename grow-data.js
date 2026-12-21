/* =========================================================
   夥伴的成長｜資料（融合夥伴、神獸、機率、價格）
   這個檔案要放在 gaudi-data.js 前面載入：高第、校園、PvP 都認得融合夥伴
   ========================================================= */
const GROW_MAX_LV = 3;                     // 最多升到 +3
const GROW_LV_BONUS = 0.05;                // 每升 1 級，攻擊 +5%
const GROW_NEED = [2, 3, 5];               // +0→+1、+1→+2、+2→+3 要連續答對幾題
const GROW_RATE = { pair: 0.65, rand: 0.30, beast: 0.05 };   // 融合結果的機率
const GROW_BOOST_BEAST = 0.25;             // 用了機率提升器，神獸的機率
const GROW_TICKET_BEAST = 0.55;            // 用了聖誕禮物盒的「神獸蛋 55% 券」，神獸的機率（不能和提升器一起用）
const GROW_EGG_MIN = { normal: 20, beast: 180 };             // 孵化時間（分鐘）
const GROW_SPEED = { price: 20, min: 10 }; // 加速器：20 金幣，縮短 10 分鐘
const GROW_BOOST_PRICE = 150;              // 機率提升器：150 金幣（每次融合最多用 1 個）
const GROW_ATK = { fuse: 20, beast: 26 };  // 融合夥伴、神獸的攻擊力
const GROW_HEARTS = 3;
const GROW_REST_HOURS = 30;                // 神獸倒下後要休息幾小時（融合夥伴可以重複得到，倒下就消失）
const GROW_STAR_ATK = 2;                   // 神獸星等：重複得到同一隻神獸星等 +1，每 1 星攻擊 +2（沒有上限）

// 10 種屬性（一棟建築或一間教室一種，特殊角色一種）；融合配方照這個順序排
const GROW_ATTRS = [
  { id: "mila", name: "米拉之家" }, { id: "batllo", name: "巴特羅之家" }, { id: "guell", name: "奎爾公園" },
  { id: "sagrada", name: "聖家堂" }, { id: "nature", name: "自然教室" }, { id: "steam", name: "STEAM LAB" },
  { id: "eclass", name: "e化教室" }, { id: "music", name: "音樂教室" }, { id: "maker", name: "創客基地" },
  { id: "special", name: "特殊角色" }
];

// 55 隻屬性組合夥伴（順序：米拉×米拉、米拉×巴特婁…特殊×特殊）
const GROW_PAIR_LIST = [
  ["f01", "浪浪石煙囪", "tentacle"], ["f02", "懷錶盆栽怪", "power"], ["f03", "馬賽克蝸牛", "cut"], ["f04", "尖塔石衛兵", "angel"],
  ["f05", "苔蘚屋頂龜", "photo"], ["f06", "齒輪煙囪機", "gear"], ["f07", "浪紋螢幕怪", "patrol"], ["f08", "迴聲石笛", "rhythm"],
  ["f09", "石匠小錘", "armor"], ["f10", "爆米花杯杯", "rocket"],
  ["f11", "鱗光屋脊龍", "rocket"], ["f12", "碎瓷蜥蜴龍", "cut"], ["f13", "彩窗翅膀貓", "angel"], ["f14", "珊瑚海葉龍", "photo"],
  ["f15", "蒸汽面具龍", "gear"], ["f16", "像素鱗片龍", "patrol"], ["f17", "骨琴龍", "rhythm"], ["f18", "拼貼面具匠", "armor"],
  ["f19", "大耳屋脊龍", "tentacle"],
  ["f20", "薑餅屋守門蜥", "shield"], ["f21", "樹柱馬賽克鹿", "angel"], ["f22", "棕櫚柱小象", "forest"], ["f23", "發條蜥蜴", "gear"],
  ["f24", "彩虹條紋蛇", "patrol"], ["f25", "碎瓷鈴鐺", "rhythm"], ["f26", "馬賽克拼拼", "repair"], ["f27", "冰角蜥蜴", "tentacle"],
  ["f28", "彩窗尖帽精靈", "forest"], ["f29", "森林柱樹人", "photo"], ["f30", "鷹架工程師", "gear"], ["f31", "彩窗投影貓", "patrol"],
  ["f32", "紅冠彩翼獸", "angel"], ["f33", "未完成的小塔", "armor"], ["f34", "紫光漩渦窗", "swirl"],
  ["f35", "葉脈小精靈", "forest"], ["f36", "顯微鏡甲蟲", "cut"], ["f37", "數位蝴蝶", "backup"], ["f38", "透翅小蟬", "rhythm"],
  ["f39", "木頭鳥屋", "armor"], ["f40", "爆米花玉米", "popcorn"],
  ["f41", "燒杯機器人", "rocket"], ["f42", "電路小蜘蛛", "patrol"], ["f43", "節拍器機械人", "rhythm"], ["f44", "3D列印獸", "repair"],
  ["f45", "漩渦護盾龍", "swirl"],
  ["f46", "雲端小雲", "backup"], ["f47", "耳機音波貓", "rhythm"], ["f48", "程式積木熊", "repair"], ["f49", "大耳方塊怪", "bigear"],
  ["f50", "音符雙胞胎", "rhythm"], ["f51", "紙箱鼓手", "armor"], ["f52", "冰角水母", "icehorn"],
  ["f53", "螺絲起子小狗", "repair"], ["f54", "紙板幽靈", "tentacle"],
  ["f55", "四合一怪怪", "swirl"]
];
// 15 隻隨機融合夥伴
const GROW_RAND_LIST = [
  ["r01", "彩虹果凍史萊姆", "photo"], ["r02", "迷路的粉筆", "cut"], ["r03", "便當盒怪", "forest"], ["r04", "橡皮擦兔", "shield"],
  ["r05", "鉛筆火箭", "rocket"], ["r06", "鬧鐘貓頭鷹", "swap"], ["r07", "書本蝙蝠", "patrol"], ["r08", "雲朵綿羊", "tentacle"],
  ["r09", "星星海膽", "power"], ["r10", "月亮麻糬", "photo"], ["r11", "摺紙狐狸", "gear"], ["r12", "彈珠水母", "backup"],
  ["r13", "毛線球小貓", "armor"], ["r14", "閃電松鼠", "rocket"], ["r15", "泡泡魚", "shield"]
];
// 神獸：四神獸＋十二星座
const GROW_BEAST_LIST = [
  ["sh01", "青龍", "dragon"], ["sh02", "白虎", "tiger"], ["sh03", "朱雀", "phoenix"], ["sh04", "玄武", "turtle"],
  ["sh05", "牡羊座", "aries"], ["sh06", "金牛座", "taurus"], ["sh07", "雙子座", "gemini"], ["sh08", "巨蟹座", "cancer"],
  ["sh09", "獅子座", "leo"], ["sh10", "處女座", "virgo"], ["sh11", "天秤座", "libra"], ["sh12", "天蠍座", "scorpio"],
  ["sh13", "射手座", "sagittarius"], ["sh14", "摩羯座", "capricorn"], ["sh15", "水瓶座", "aquarius"], ["sh16", "雙魚座", "pisces"]
];
const GROW_BEAST_TOTAL = 16;               // 神獸總數（還沒開放的會顯示「即將登場」）

const GROW_MONS = [
  ...GROW_PAIR_LIST.map(([id, name, skill]) => ({ id, name, skill, kind: "fuse", b: "grow" })),
  ...GROW_RAND_LIST.map(([id, name, skill]) => ({ id, name, skill, kind: "rand", b: "grow" })),
  ...GROW_BEAST_LIST.map(([id, name, skill]) => ({ id, name, skill, kind: "beast", b: "grow" }))
];
const isGrowId = id => /^(f\d\d|r\d\d|sh\d\d)$/.test(String(id));
const growMon = id => GROW_MONS.find(m => m.id === id);
const isBeastId = id => /^sh\d\d$/.test(String(id));

// 神獸的招式（一般戰鬥）
const BEAST_SKILLS = {
  dragon:  { name: "青龍騰雲", desc: "不用答題，直接造成 45 點傷害（不會被擋下），而且接下來 2 次答對每次多 8 點傷害" },
  tiger:   { name: "白虎咆哮", desc: "接下來 3 次答對，傷害都變 1.5 倍，而且這一題拿掉一個錯的選項" },
  phoenix: { name: "朱雀浴火", desc: "出戰的夥伴每隻都補 1 顆愛心，而且下一隻倒下的夥伴會自動以 1 顆愛心復活" },
  turtle:  { name: "玄武鎮守", desc: "接下來 3 次答錯都不會受傷，而且站在前面的夥伴多 1 顆暫時的愛心" }
};
// 十二星座的招式：名字不同，效果分成四種（同青龍、白虎、朱雀、玄武）
const ZODIAC_SKILLS = {
  aries: ["牡羊衝鋒", "dragon"], scorpio: ["天蠍毒刺", "dragon"], sagittarius: ["流星箭雨", "dragon"],
  leo: ["獅王怒吼", "tiger"], gemini: ["雙子合擊", "tiger"], libra: ["天秤裁決", "tiger"],
  virgo: ["麥穗祝福", "phoenix"], aquarius: ["寶瓶甘泉", "phoenix"], pisces: ["雙魚月光", "phoenix"],
  taurus: ["金牛鐵壁", "turtle"], cancer: ["蟹殼守護", "turtle"], capricorn: ["山羊磐石", "turtle"]
};
Object.entries(ZODIAC_SKILLS).forEach(([k, [name, base]]) => {
  BEAST_SKILLS[k] = { name, base, desc: BEAST_SKILLS[base].desc };
});
const skillBase = key => (BEAST_SKILLS[key] && BEAST_SKILLS[key].base) || key;   // 星座招式 → 對應的四神獸效果
const DRAGON_DAMAGE = 45;

// 夥伴的等級：存在 stu.gaudi.lv（各頁面讀進學生資料後用 setPartnerLv 設定）
let PARTNER_LV = {}, PARTNER_CAUGHT = {};
// caught：這位同學的夥伴數量（stu.gaudi.caught），用來算神獸星等
function setPartnerLv(obj, caught) { PARTNER_LV = obj || {}; if (caught !== undefined) PARTNER_CAUGHT = caught || {}; }
const lvOf = (id, map) => Math.max(0, Math.min(GROW_MAX_LV, Number((map || PARTNER_LV)[id]) || 0));
// 每級攻擊 +5%；攻擊力很低的夥伴 5% 不到 1 點，所以每級至少 +1
const lvBoost = (atk, lv) => lv > 0 ? Math.max(atk + lv, Math.round(atk * (1 + GROW_LV_BONUS * lv))) : atk;
const lvTag = (id, map) => { const n = lvOf(id, map); return n ? `+${n}` : ""; };
// 神獸星等：第 1 隻是 0 星，之後每重複得到 1 隻就 +1 星（沒有上限；只有神獸有星等）
// map：這位同學的夥伴數量 caught（不傳就用自己的）
const starOf = (id, map) => isBeastId(id) ? Math.max(0, Math.floor(Number((map || PARTNER_CAUGHT)[id]) || 0) - 1) : 0;
const starBoost = (atk, star) => atk + GROW_STAR_ATK * Math.max(0, star || 0);
const starTag = (id, map) => { const n = starOf(id, map); return n ? `✦${n}` : ""; };

function growImg(id) { return "images/grow/" + id + ".jpg"; }

// 夥伴的屬性（融合用）：高第／校園的野生怪獸才有；守護精靈、紀念夥伴、融合夥伴沒有
function growAttrOf(m) {
  if (!m || !m.b || String(m.id).startsWith("g") || m.b === "grow") return null;
  const a = m.attr || m.b;   // 冬至湯圓：b 是 "tangyuan"，融合時算「特殊角色」
  return GROW_ATTRS.some(x => x.id === a) ? a : null;
}
// 兩種屬性 → 第幾隻組合夥伴
function growPairId(a, b) {
  let i = GROW_ATTRS.findIndex(x => x.id === a), j = GROW_ATTRS.findIndex(x => x.id === b);
  if (i < 0 || j < 0) return null;
  if (i > j) [i, j] = [j, i];
  const n = GROW_ATTRS.length;
  let idx = 0;
  for (let k = 0; k < i; k++) idx += n - k;
  idx += j - i;
  return GROW_PAIR_LIST[idx][0];
}
// 融合結果的機率（boost：有沒有用機率提升器）
// boost：false＝平常、true＝機率提升器、"t55"＝神獸蛋 55% 券
function growRates(boost) {
  const beast = boost === "t55" ? GROW_TICKET_BEAST : boost ? GROW_BOOST_BEAST : GROW_RATE.beast;
  const rest = 1 - beast, base = GROW_RATE.pair + GROW_RATE.rand;
  return { beast, pair: rest * GROW_RATE.pair / base, rand: rest * GROW_RATE.rand / base };
}
// 擲一次融合結果：回傳 { id, kind }
function growRoll(attrA, attrB, boost, rnd = Math.random) {
  const R = growRates(boost), r = rnd();
  if (r < R.beast) {
    const b = GROW_BEAST_LIST[Math.floor(rnd() * GROW_BEAST_LIST.length)];
    return { id: b[0], kind: "beast" };
  }
  if (r < R.beast + R.pair) return { id: growPairId(attrA, attrB), kind: "pair" };
  const x = GROW_RAND_LIST[Math.floor(rnd() * GROW_RAND_LIST.length)];
  return { id: x[0], kind: "rand" };
}
