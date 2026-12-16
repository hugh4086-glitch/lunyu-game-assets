/**
 * 討海人：黑潮圖鑑｜後台程式（Google Apps Script）
 * 設計者 © Hugh.J（陽明高中國文科 江和育）
 *
 * 使用方式：
 * 1. 建一個新的 Google 試算表 → 擴充功能 → Apps Script，把這整份貼進 Code.gs。
 * 2. 在編輯器上方選 setup，按「執行」一次（第一次會要求授權）。
 *    執行完到「執行紀錄」看教師密碼；也可以到試算表「設定」分頁看或修改。
 * 3. 選 installWeeklyCleanup，按「執行」一次（每週一清除訪客資料）。
 * 4. 部署 → 新增部署作業 → 類型選「網頁應用程式」
 *    執行身分：我；存取權：任何人 → 部署，取得網址。
 *    學生網址：部署網址；教師看板：部署網址加上 ?page=teacher
 *
 * 網頁（Index、Teacher）與預設內容放在 GitHub，這份程式會自動抓最新版。
 * 魚種、台詞、書籍、劇情的文字都在試算表裡，可以直接修改，不用改程式。
 * 劇情分頁（劇情主線、劇情事件、日常台詞、小安提問、結局、圖鑑補文）：
 *   改「台詞、選項、回應、題目」等文字欄即可；「條件代碼、時機代碼、情境代碼、結局代碼」是程式判斷用的，請不要改。
 */

const BRANCH = 'main';
const CFG = {
  RAW: 'https://raw.githubusercontent.com/hugh4086-glitch/lunyu-game-assets/' + BRANCH + '/ocean/',
  TZ: 'Asia/Taipei',
  HTML_TTL: 600,
  CONTENT_TTL: 300
};

const SH = {
  SET: '設定', CODE: '驗證碼', GUEST: '訪客', SAVE: '存檔', REFL: '心得',
  SP: '魚種', LINE: '台詞', BOOK: '書籍',
  MAIN: '劇情主線', EV: '劇情事件', DAILY: '日常台詞', QUIZ: '小安提問', END: '結局', DEXADD: '圖鑑補文'
};

const HEAD = {
  '設定': ['項目', '內容', '說明'],
  '驗證碼': ['班級', '驗證碼', '到期日', '啟用'],
  '訪客': ['代號', '驗證碼', '訪客資料', '密碼', '建立時間', '最後登入'],
  '存檔': ['帳號', '身分', '班級', '座號', '訪客資料', '月份', '第幾輪', '已過天數', '圖鑑', '金錢', '海洋健康', '傷害保育', '狀態', '更新時間', '存檔資料'],
  '心得': ['時間', '帳號', '身分', '班級', '座號', '訪客資料', '心得']
};

const SP_COLS = [
  ['id', '編號'], ['name', '名稱'], ['sci', '學名'], ['type', '類型'], ['wiki', '維基條目（英文）'],
  ['photo', '照片網址（選填，填了就取代維基照片）'], ['photoCredit', '照片出處（選填）'],
  ['litSrc', '文學出處'], ['lit', '文學內容'], ['quote', '短引文'], ['fact', '真實資料'],
  ['iucn', 'IUCN 紅皮書'], ['guide', '海鮮指南'], ['law', '臺灣規範'],
  ['season', '季節（1到12月，0不出現、1可能、2盛產）'], ['seasonNote', '季節與天氣說明'],
  ['lenMin', '體長下限cm'], ['lenMax', '體長上限cm'], ['wtMin', '體重下限kg'], ['wtMax', '體重上限kg'],
  ['price', '每公斤價格'], ['power', '力量1到10'], ['stamina', '耐力1到10'],
  ['methods', '漁法倍率'], ['weather', '天氣倍率'], ['minLen', '法定最小體長cm'], ['color', '像素顏色']
];
const LINE_COLS = [['who', '角色（captain老船長／sailor水手）'], ['ctx', '情境'], ['aff', '好感度門檻'], ['text', '台詞'], ['src', '出處']];
const BOOK_COLS = [['id', '編號'], ['title', '書名'], ['body', '內容（一行一段）'], ['reveal', '讀完揭露的圖鑑編號']];
const STORY = {
  main: [SH => SH.MAIN, [['ch', '章'], ['title', '章名'], ['ver', '版本'], ['cond', '條件代碼（勿改）'], ['condNote', '條件說明'], ['who', '說話者'], ['text', '台詞'], ['src', '出處'], ['opt', '玩家選項'], ['resp', '選項回應']]],
  events: [SH => SH.EV, [['code', '代號'], ['when', '時機代碼（勿改）'], ['whenNote', '時機說明'], ['who', '說話者'], ['text', '台詞']]],
  daily: [SH => SH.DAILY, [['who', '角色'], ['ctx', '情境代碼（勿改）'], ['ctxNote', '情境說明'], ['text', '台詞']]],
  quiz: [SH => SH.QUIZ, [['id', '題號'], ['ch', '章'], ['when', '事件代碼（勿改）'], ['q', '題目'], ['a', '選項A'], ['b', '選項B'], ['c', '選項C'], ['ans', '正解'], ['ok', '答對回應'], ['ng', '答錯回應'], ['dex', '答案所在圖鑑編號'], ['note', '說明']]],
  endings: [SH => SH.END, [['id', '結局代碼（勿改）'], ['name', '結局名'], ['rule', '判定條件說明'], ['cond', '附加條件代碼（勿改）'], ['who', '說話者'], ['text', '文字']]],
  dexadd: [SH => SH.DEXADD, [['sp', '物種編號'], ['tab', '分頁（真實資料／保育）'], ['text', '要加的文字'], ['src', '來源']]]
};
const STORY_SEND = { main: ['ch', 'title', 'cond', 'who', 'text', 'src', 'opt', 'resp'], events: ['when', 'who', 'text'], daily: ['who', 'ctx', 'text'], quiz: ['id', 'ch', 'when', 'q', 'a', 'b', 'c', 'ans', 'ok', 'ng', 'dex'], endings: ['id', 'name', 'cond', 'who', 'text'], dexadd: ['sp', 'tab', 'text', 'src'] };

/* ========== 部署與網頁 ========== */

function doGet(e) {
  const page = (e && e.parameter && e.parameter.page === 'teacher') ? 'Teacher' : 'Index';
  const title = getSetting_('遊戲名稱') || '討海人：黑潮圖鑑';
  return HtmlService.createHtmlOutput(getHtml_(page))
    .setTitle(page === 'Teacher' ? title + '・教師看板' : title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getHtml_(name) {
  const hit = cacheGetBig_('html_' + name);
  if (hit != null) return hit;
  const html = UrlFetchApp.fetch(CFG.RAW + name + '.html?t=' + Date.now(), { muteHttpExceptions: true });
  if (html.getResponseCode() !== 200) throw new Error('抓不到網頁（' + html.getResponseCode() + '），請稍後再試。');
  const text = html.getContentText('UTF-8').split('@@BRANCH@@').join(BRANCH);
  cachePutBig_('html_' + name, text, CFG.HTML_TTL);
  return text;
}

/* 大字串分片快取：CacheService 每個值上限 100 KB（位元組），中文一字 3 bytes，
   所以每片 25000 字元（最多約 75 KB）；寫入失敗不影響遊戲，只是下次重抓。 */
const CACHE_PART = 25000;

function cacheGetBig_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get(key + '_n'));
    if (!n) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + '_' + i);
    const got = cache.getAll(keys);
    if (!keys.every(k => got[k] != null)) return null;
    return keys.map(k => got[k]).join('');
  } catch (err) { return null; }
}

function cachePutBig_(key, text, ttl) {
  try {
    const parts = {};
    let n = 0;
    for (let i = 0; i < text.length; i += CACHE_PART) { parts[key + '_' + n] = text.slice(i, i + CACHE_PART); n++; }
    parts[key + '_n'] = String(n);
    CacheService.getScriptCache().putAll(parts, ttl);
  } catch (err) {}
}

/** 更新 GitHub 上的網頁後，若想立刻生效，執行這個函式清除快取。 */
function clearCache() {
  const cache = CacheService.getScriptCache();
  const keys = [];
  ['html_Index', 'html_Teacher', 'content'].forEach(k => { for (let i = 0; i < 40; i++) keys.push(k + '_' + i); keys.push(k + '_n'); });
  cache.removeAll(keys);
}

/* ========== 初次設定 ========== */

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(CFG.TZ);
  Object.keys(HEAD).forEach(n => sheet_(n));
  const set = sheet_(SH.SET);
  if (set.getLastRow() < 2) {
    const pw = randCode_(6);
    set.getRange(2, 1, 5, 3).setValues([
      ['遊戲名稱', '討海人：黑潮圖鑑', '顯示在網頁標題'],
      ['教師密碼', pw, '進入教師看板用，可自行修改'],
      ['訪客驗證碼', randCode_(5), '給其他學校或班級的訪客使用'],
      ['訪客啟用', 'TRUE', 'TRUE 開放／FALSE 關閉'],
      ['每月天數', 1, '遊戲中每個月有幾天（1 = 一節課走完一年；2 或 3 = 長版）']
    ]);
    Logger.log('教師密碼：' + pw);
  }
  if (String(getSetting_('開放心得天數')) === '') set.appendRow(['開放心得天數', 0, '玩到第幾天就開放寫航海日記（0 = 走完一年才寫，例如填 12）']);
  const code = sheet_(SH.CODE);
  if (code.getLastRow() < 2) {
    code.getRange(2, 1, 2, 4).setValues([['113', randCode_(5), '', true], ['116', randCode_(5), '', true]]);
    code.getRange(2, 4, 2, 1).insertCheckboxes();
  }
  const content = fetchDefaultContent_();
  if (sheetEmpty_(SH.SP)) writeTable_(SH.SP, SP_COLS, content.species);
  if (sheetEmpty_(SH.LINE)) writeTable_(SH.LINE, LINE_COLS, content.lines);
  if (sheetEmpty_(SH.BOOK)) writeTable_(SH.BOOK, BOOK_COLS, content.books);
  if (String(getSetting_('結局金錢門檻')) === '') set.appendRow(['結局金錢門檻', 3000, '「潮水未歇」結局需要的金錢']);
  if (String(getSetting_('結局海洋健康門檻')) === '') set.appendRow(['結局海洋健康門檻', 65, '「海不只有魚」結局需要的海洋健康']);
  setupStory_(false);
  clearCache();
  Logger.log('設定完成。教師密碼請看「設定」分頁。');
}

/** 劇情分頁：空的才寫入；force 為 true 時覆蓋。 */
function setupStory_(force) {
  const r = UrlFetchApp.fetch(CFG.RAW + 'story.json?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('抓不到劇情內容（' + r.getResponseCode() + '）');
  const st = JSON.parse(r.getContentText('UTF-8'));
  Object.keys(STORY).forEach(k => { const name = STORY[k][0](SH); if (force || sheetEmpty_(name)) writeTable_(name, STORY[k][1], st[k]); });
}

/** 想把劇情分頁恢復成 GitHub 上的預設內容時執行（會覆蓋你在試算表改過的劇情文字）。 */
function resetStoryFromGitHub() { setupStory_(true); clearCache(); }

/** 只把「台詞」分頁換成 GitHub 上的最新版（魚種、書籍不動；會覆蓋你在台詞分頁改過的文字）。 */
function updateLinesFromGitHub() {
  writeTable_(SH.LINE, LINE_COLS, fetchDefaultContent_().lines);
  clearCache();
}

/** 想把魚種、台詞、書籍恢復成 GitHub 上的預設內容時執行（會覆蓋你在試算表改過的文字）。 */
function resetContentFromGitHub() {
  const content = fetchDefaultContent_();
  writeTable_(SH.SP, SP_COLS, content.species);
  writeTable_(SH.LINE, LINE_COLS, content.lines);
  writeTable_(SH.BOOK, BOOK_COLS, content.books);
  clearCache();
}

function fetchDefaultContent_() {
  const r = UrlFetchApp.fetch(CFG.RAW + 'content.json?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('抓不到預設內容（' + r.getResponseCode() + '）');
  return JSON.parse(r.getContentText('UTF-8'));
}

function installWeeklyCleanup() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'weeklyCleanup') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weeklyCleanup').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).create();
}

/** 每週一清除所有訪客資料（含存檔與心得）。 */
function weeklyCleanup() {
  const ids = readRows_(SH.GUEST).map(r => String(r['代號']));
  deleteGuestIds_(ids);
}

/* ========== 學生與訪客 ========== */

function getLoginInfo() {
  const classes = readRows_(SH.CODE).map(r => String(r['班級'])).filter((c, i, a) => c && a.indexOf(c) === i);
  return { classes: classes, title: getSetting_('遊戲名稱') || '討海人：黑潮圖鑑' };
}

function studentLogin(cls, seat, code) {
  const a = { t: 's', cls: String(cls), seat: String(seat), code: String(code) };
  return loginResult_(resolveAuth_(a), a);
}

function guestLogin(code, nick, pin) {
  const a = { t: 'g', code: String(code), nick: String(nick), pin: String(pin) };
  return loginResult_(resolveAuth_(a, true), a);
}

function loginResult_(u, a) {
  const row = findSave_(u.key);
  return {
    auth: a, key: u.key, label: u.label, kind: u.kind,
    state: row ? row['存檔資料'] : '',
    content: getContent(),
    days: Number(getSetting_('每月天數')) || 3,
    reflectDays: Number(getSetting_('開放心得天數')) || 0
  };
}

function saveState(a, stateJson, summary) {
  const u = resolveAuth_(a);
  if (typeof stateJson !== 'string' || stateJson.length > 45000) throw new Error('存檔資料太大');
  const s = summary || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_(SH.SAVE);
    const vals = [u.key, u.kind === 's' ? '學生' : '訪客', u.cls || '', u.seat || '', u.nick || '',
      s.month || '', s.cycle || '', s.days || 0, s.dex || 0, s.money || 0, s.health || 0, s.harm || 0, s.status || '',
      now_(), stateJson];
    const r = rowIndexOf_(sh, 1, u.key);
    if (r) sh.getRange(r, 1, 1, vals.length).setValues([vals]);
    else sh.appendRow(vals);
  } finally { lock.releaseLock(); }
  return { ok: true, time: now_() };
}

function submitReflection(a, text) {
  const u = resolveAuth_(a);
  const t = String(text || '').trim();
  if (t.length < 10) throw new Error('心得至少寫 10 個字');
  if (t.length > 3000) throw new Error('心得太長了（上限 3000 字）');
  sheet_(SH.REFL).appendRow([now_(), u.key, u.kind === 's' ? '學生' : '訪客', u.cls || '', u.seat || '', u.nick || '', t]);
  return { ok: true };
}

function resolveAuth_(a, allowCreate) {
  if (!a || !a.t) throw new Error('請重新登入');
  if (a.t === 's') {
    const cls = String(a.cls || '').trim(), seat = parseInt(a.seat, 10), code = String(a.code || '').trim().toUpperCase();
    if (!cls || !seat || seat < 1 || seat > 60) throw new Error('請輸入正確的座號');
    const row = readRows_(SH.CODE).find(r => String(r['班級']) === cls && String(r['驗證碼']).trim().toUpperCase() === code);
    if (!row) throw new Error('驗證碼不正確');
    if (!isOn_(row['啟用'])) throw new Error('這個驗證碼目前沒有開放');
    if (row['到期日'] && new Date(row['到期日']).getTime() + 86400000 < Date.now()) throw new Error('這個驗證碼已經過期');
    const s2 = ('0' + seat).slice(-2);
    return { key: 'S-' + cls + '-' + s2, kind: 's', cls: cls, seat: s2, label: cls + ' 班 ' + s2 + ' 號' };
  }
  if (a.t === 'g') {
    const code = String(a.code || '').trim().toUpperCase(), nick = String(a.nick || '').trim(), pin = String(a.pin || '').trim();
    if (!nick || nick.length > 30) throw new Error('請輸入訪客資料（30 字以內）');
    if (!/^[0-9]{4}$/.test(pin)) throw new Error('請輸入 4 位數字的個人密碼');
    if (!isOn_(getSetting_('訪客啟用'))) throw new Error('訪客登入目前沒有開放');
    if (String(getSetting_('訪客驗證碼')).trim().toUpperCase() !== code) throw new Error('驗證碼不正確');
    const sh = sheet_(SH.GUEST);
    const rows = readRows_(SH.GUEST);
    const hit = rows.find(r => String(r['驗證碼']).toUpperCase() === code && String(r['訪客資料']) === nick);
    if (hit) {
      if (String(hit['密碼']) !== pin) throw new Error('這個訪客資料已經有人使用。如果是你本人，請確認密碼；如果不是，請在名稱後面加上學校或班級座號。');
      const r = rowIndexOf_(sh, 1, hit['代號']);
      if (r) sh.getRange(r, 6).setValue(now_());
      return { key: 'G-' + hit['代號'], kind: 'g', nick: nick, label: '訪客 ' + nick };
    }
    if (!allowCreate) throw new Error('請重新登入');
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const props = PropertiesService.getScriptProperties();
      const n = Number(props.getProperty('guestSeq') || 0) + 1;
      props.setProperty('guestSeq', String(n));
      const id = 'G' + ('000' + n).slice(-4);
      sh.appendRow([id, code, nick, "'" + pin, now_(), now_()]);
      return { key: 'G-' + id, kind: 'g', nick: nick, label: '訪客 ' + nick };
    } finally { lock.releaseLock(); }
  }
  throw new Error('請重新登入');
}

/* ========== 內容（魚種、台詞、書籍） ========== */

function getContent() {
  const hit = cacheGetBig_('content');
  if (hit != null) { try { return JSON.parse(hit); } catch (err) {} }
  const c = {
    species: readTable_(SH.SP, SP_COLS),
    lines: readTable_(SH.LINE, LINE_COLS),
    books: readTable_(SH.BOOK, BOOK_COLS),
    story: {},
    ending: { money: Number(getSetting_('結局金錢門檻')) || 3000, health: Number(getSetting_('結局海洋健康門檻')) || 65 }
  };
  Object.keys(STORY).forEach(k => {
    const name = STORY[k][0](SH);
    if (!SpreadsheetApp.getActive().getSheetByName(name)) return;
    c.story[k] = readTable_(name, STORY[k][1]).map(o => { const x = {}; STORY_SEND[k].forEach(f => { if (o[f] !== '') x[f] = o[f]; }); return x; });
  });
  cachePutBig_('content', JSON.stringify(c), CFG.CONTENT_TTL);
  return c;
}

/* ========== 教師看板 ========== */

function teacherData(pw) {
  checkPw_(pw);
  const players = readRows_(SH.SAVE).map(r => ({
    key: r['帳號'], kind: r['身分'], cls: String(r['班級'] || ''), seat: String(r['座號'] || ''), nick: r['訪客資料'],
    month: r['月份'], cycle: r['第幾輪'], days: r['已過天數'], dex: r['圖鑑'], money: r['金錢'], health: r['海洋健康'],
    harm: r['傷害保育'], status: r['狀態'], time: fmt_(r['更新時間']), st: statsOf_(r['存檔資料'])
  }));
  const refl = readRows_(SH.REFL).map(r => ({
    time: fmt_(r['時間']), key: r['帳號'], kind: r['身分'], cls: String(r['班級'] || ''), seat: String(r['座號'] || ''), nick: r['訪客資料'], text: r['心得']
  }));
  const codes = readRows_(SH.CODE).map(r => ({ cls: String(r['班級']), code: String(r['驗證碼']), expiry: fmtDate_(r['到期日']), on: isOn_(r['啟用']) }));
  const guests = readRows_(SH.GUEST).map(r => ({ id: r['代號'], code: r['驗證碼'], nick: r['訪客資料'], pin: String(r['密碼']), created: fmt_(r['建立時間']), last: fmt_(r['最後登入']) }));
  return {
    players: players, reflections: refl, codes: codes, guests: guests,
    guestCode: String(getSetting_('訪客驗證碼') || ''), guestOn: isOn_(getSetting_('訪客啟用')),
    title: getSetting_('遊戲名稱') || '討海人：黑潮圖鑑', now: now_(),
    url: (function () { try { return ScriptApp.getService().getUrl(); } catch (e) { return ''; } })()
  };
}

function statsOf_(json) {
  try {
    const g = JSON.parse(json || '{}'), a = g.ach || {};
    return { dexTotal: g.dexTotal || 0, twin: !!a.twin, rel: a.rel || 0, illegal: a.illegal || 0, ghost: a.ghost || 0, theft: a.theft || 0, bow: !!a.bow, harpoon: !!a.harpoon, quests: g.qDone || 0, reflected: !!g.reflected, said: (g.st && g.st.ansT) || {}, ending: (g.st && g.st.endName) || '' };
  } catch (e) { return {}; }
}

function setClassCode(pw, cls, code, expiry, on) {
  checkPw_(pw);
  cls = String(cls || '').trim();
  if (!cls) throw new Error('請輸入班級');
  code = String(code || '').trim().toUpperCase() || randCode_(5);
  const sh = sheet_(SH.CODE);
  const r = rowIndexOf_(sh, 1, cls);
  const vals = [cls, code, expiry ? new Date(expiry) : '', !!on];
  if (r) sh.getRange(r, 1, 1, 4).setValues([vals]);
  else { sh.appendRow(vals); sh.getRange(sh.getLastRow(), 4).insertCheckboxes(); }
  return teacherData(pw);
}

function removeClassCode(pw, cls) {
  checkPw_(pw);
  const sh = sheet_(SH.CODE);
  const r = rowIndexOf_(sh, 1, String(cls));
  if (r) sh.deleteRow(r);
  return teacherData(pw);
}

function newCode(pw) { checkPw_(pw); return randCode_(5); }

function setGuestCode(pw, code, on) {
  checkPw_(pw);
  setSetting_('訪客驗證碼', String(code || '').trim().toUpperCase() || randCode_(5));
  setSetting_('訪客啟用', on ? 'TRUE' : 'FALSE');
  return teacherData(pw);
}

function deleteGuests(pw, ids) {
  checkPw_(pw);
  deleteGuestIds_((ids || []).map(String));
  return teacherData(pw);
}

function resetPlayer(pw, key) {
  checkPw_(pw);
  const sh = sheet_(SH.SAVE);
  const r = rowIndexOf_(sh, 1, String(key));
  if (r) sh.deleteRow(r);
  return teacherData(pw);
}

function deleteGuestIds_(ids) {
  if (!ids.length) return;
  const set = {};
  ids.forEach(id => set[id] = true);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    deleteWhere_(SH.GUEST, 1, v => set[String(v)]);
    deleteWhere_(SH.SAVE, 1, v => String(v).indexOf('G-') === 0 && set[String(v).slice(2)]);
    deleteWhere_(SH.REFL, 2, v => String(v).indexOf('G-') === 0 && set[String(v).slice(2)]);
  } finally { lock.releaseLock(); }
}

function checkPw_(pw) {
  const real = String(getSetting_('教師密碼') || '');
  if (!real || String(pw || '') !== real) throw new Error('教師密碼不正確');
}

/* ========== 工具 ========== */

function sheet_(name) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (HEAD[name]) { sh.getRange(1, 1, 1, HEAD[name].length).setValues([HEAD[name]]).setFontWeight('bold'); sh.setFrozenRows(1); }
  }
  return sh;
}

function sheetEmpty_(name) { return sheet_(name).getLastRow() < 2; }

function readRows_(name) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const vals = sh.getRange(1, 1, last, sh.getLastColumn()).getValues();
  const head = vals[0].map(String);
  return vals.slice(1).filter(r => r.some(c => c !== '' && c !== null)).map(r => {
    const o = {};
    head.forEach((h, i) => o[h] = r[i]);
    return o;
  });
}

function writeTable_(name, cols, items) {
  const sh = sheet_(name);
  sh.clearContents();
  const rows = [cols.map(c => c[1])].concat((items || []).map(it => cols.map(c => it[c[0]] == null ? '' : it[c[0]])));
  sh.getRange(1, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows.map(r => r.map(v => typeof v === 'number' ? String(v) : v)));
  sh.getRange(1, 1, 1, cols.length).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange(1, 1, rows.length, cols.length).setWrap(true).setVerticalAlignment('top');
}

function readTable_(name, cols) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, cols.length).getDisplayValues();
  return vals.filter(r => String(r[0]).trim() !== '').map(r => {
    const o = {};
    cols.forEach((c, i) => o[c[0]] = String(r[i]));
    return o;
  });
}

function rowIndexOf_(sh, col, value) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(value)) return i + 2;
  return 0;
}

function deleteWhere_(name, col, test) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return;
  const vals = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = vals.length - 1; i >= 0; i--) if (test(vals[i][0])) sh.deleteRow(i + 2);
}

function findSave_(key) {
  const sh = sheet_(SH.SAVE);
  const r = rowIndexOf_(sh, 1, key);
  if (!r) return null;
  const vals = sh.getRange(r, 1, 1, HEAD[SH.SAVE].length).getValues()[0];
  const o = {};
  HEAD[SH.SAVE].forEach((h, i) => o[h] = vals[i]);
  return o;
}

function getSetting_(k) {
  const r = readRows_(SH.SET).find(x => String(x['項目']) === k);
  return r ? r['內容'] : '';
}

function setSetting_(k, v) {
  const sh = sheet_(SH.SET);
  const r = rowIndexOf_(sh, 1, k);
  if (r) sh.getRange(r, 2).setValue(v); else sh.appendRow([k, v, '']);
}

function isOn_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

function randCode_(n) {
  const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += ch.charAt(Math.floor(Math.random() * ch.length));
  return s;
}

function now_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy/MM/dd HH:mm:ss'); }
function fmt_(v) { return v instanceof Date ? Utilities.formatDate(v, CFG.TZ, 'yyyy/MM/dd HH:mm') : String(v || ''); }
function fmtDate_(v) { return v instanceof Date ? Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd') : String(v || ''); }
