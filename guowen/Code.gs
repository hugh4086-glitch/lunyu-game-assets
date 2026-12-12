/**
 * 國文基本功：書坊校書記｜後台程式（Google Apps Script）
 * 設計者 © Hugh.J（陽明高中國文科 江和育）
 *
 * 使用方式：
 * 1. 建一個新的 Google 試算表 → 擴充功能 → Apps Script，把這整份貼進 Code.gs。
 * 2. 專案設定（齒輪）→ 指令碼屬性 → 新增：名稱 GEMINI_API_KEY，值貼上金鑰。
 * 3. 在編輯器上方選 setup，按「執行」一次（第一次會要求授權）。
 *    教師密碼在試算表「設定」分頁。setup 也會裝好「每小時檢查新課」的觸發條件。
 * 4. 到「名單」分頁貼上兩班的班級、座號、身分證末四碼。
 * 5. 部署 → 新增部署作業 → 類型選「網頁應用程式」
 *    執行身分：我；存取權：任何人 → 部署，取得網址。
 *    學生網址：部署網址；教師看板：部署網址加上 ?page=teacher
 *
 * 流程：「國文基本功」資料夾裡每課一個 L○ 資料夾，有「01 題目」（Claude）與「02 稿件」（ChatGPT）後，
 * 每小時的檢查會請 Gemini 審稿、寫入「03 審稿」、匯入題庫，並寄信通知老師到教師看板確認發布。
 * 網頁放在 GitHub，這份程式會自動抓最新版。
 */

const CFG = {
  RAW: 'https://raw.githubusercontent.com/hugh4086-glitch/lunyu-game-assets/main/guowen/',
  ROOT_FOLDER_ID: '1LPqs5OVGYXO9LzrYkb-oB05-I5r3Zpwc',
  TZ: 'Asia/Taipei',
  HTML_TTL: 600
};

const SH = { SET: '設定', ROSTER: '名單', LESSON: '課次', BANK: '題庫', PROG: '進度', EXAM: '統整考', SCORE: '成績' };

const HEAD = {
  '設定': ['項目', '內容', '說明'],
  '名單': ['班級', '座號', '身分證末四碼'],
  '課次': ['課次', '名稱', '段考', '狀態', '匯入時間', '自動檢查', 'Gemini審稿'],
  '題庫': ['課次', '題號', '題型', '題幹', '選項', '答案', '詳解', '稿件句', '錯字詞', '考點', '線索', '附加資料'],
  '進度': ['班級', '座號', '課次', '完成', '總校分數', '更新時間', '存檔資料'],
  '統整考': ['段考', '題數', '開放'],
  '成績': ['時間', '班級', '座號', '段考', '答對', '題數', '分數']
};

const TYPES = ['字形', '字音', '字義', '成語'];

/* ========== 部署與網頁 ========== */

function doGet(e) {
  const page = (e && e.parameter && e.parameter.page === 'teacher') ? 'teacher' : 'index';
  const title = '國文基本功・書坊校書記';
  return HtmlService.createHtmlOutput(getHtml_(page))
    .setTitle(page === 'teacher' ? title + '・教師看板' : title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getHtml_(name) {
  const cache = CacheService.getScriptCache();
  const meta = cache.get('html_' + name + '_n');
  if (meta) {
    const keys = [];
    for (let i = 0; i < Number(meta); i++) keys.push('html_' + name + '_' + i);
    const got = cache.getAll(keys);
    if (keys.every(k => got[k] != null)) return keys.map(k => got[k]).join('');
  }
  const res = UrlFetchApp.fetch(CFG.RAW + name + '.html?t=' + Date.now(), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('抓不到網頁（' + res.getResponseCode() + '），請稍後再試。');
  const text = res.getContentText('UTF-8');
  const size = 90000, parts = {};
  let n = 0;
  for (let i = 0; i < text.length; i += size) { parts['html_' + name + '_' + n] = text.slice(i, i + size); n++; }
  parts['html_' + name + '_n'] = String(n);
  try { cache.putAll(parts, CFG.HTML_TTL); } catch (err) {}
  return text;
}

/* ========== 初始設定 ========== */

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(CFG.TZ);
  Object.keys(HEAD).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEAD[name].length).setValues([HEAD[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  ss.getSheetByName(SH.ROSTER).getRange('A:C').setNumberFormat('@');
  const set = ss.getSheetByName(SH.SET);
  if (String(getSetting_('教師密碼')) === '') {
    const pw = String(Math.floor(100000 + Math.random() * 900000));
    set.appendRow(['教師密碼', pw, '進入教師看板用，可自行修改']);
    Logger.log('教師密碼：' + pw);
  }
  if (String(getSetting_('GEMINI_MODEL')) === '') set.appendRow(['GEMINI_MODEL', 'gemini-flash-latest', 'Gemini 審稿用的模型名稱；審稿失敗時可改成 AI Studio 列出的其他模型']);
  if (String(getSetting_('總校門檻')) === '') set.appendRow(['總校門檻', 0.8, '總校（Boss）通過比例']);
  if (String(getSetting_('總校題數')) === '') set.appendRow(['總校題數', 12, '每次總校最多幾題']);
  const s1 = ss.getSheetByName('工作表1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0) ss.deleteSheet(s1);
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'checkNewLessons') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkNewLessons').timeBased().everyHours(1).create();
  Logger.log('設定完成。教師密碼請看「設定」分頁；請到「名單」分頁貼上學生資料。');
}

function getSetting_(key) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.SET);
  if (!sh) return '';
  const v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === key) return v[i][1];
  return '';
}

/* ========== 試算表工具 ========== */

function sheet_(name) { return SpreadsheetApp.getActive().getSheetByName(name); }

function rows_(name) {
  const sh = sheet_(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEAD[name].length).getValues();
}

function now_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy/MM/dd HH:mm'); }

function lessonNum_(l) { const m = String(l).match(/\d+/); return m ? Number(m[0]) : 0; }

/* ========== 新課檢查（每小時） ========== */

function checkNewLessons() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return [];
  try {
    const done = {};
    rows_(SH.LESSON).forEach(r => { done[String(r[0])] = true; });
    const root = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID);
    const it = root.getFolders();
    const imported = [];
    while (it.hasNext()) {
      const f = it.next();
      const name = f.getName().trim();
      if (!/^L\d+$/.test(name) || done[name]) continue;
      const q = findDoc_(f, '01 題目'), s = findDoc_(f, '02 稿件');
      if (!q || !s) continue;
      importLesson_(name, f, q, s);
      imported.push(name);
    }
    if (imported.length) notify_(imported);
    return imported;
  } finally { lock.releaseLock(); }
}

function findDoc_(folder, title) {
  const it = folder.getFilesByName(title);
  while (it.hasNext()) {
    const file = it.next();
    if (file.getMimeType() === MimeType.GOOGLE_DOCS) return file;
  }
  return null;
}

function docText_(file) { return DocumentApp.openById(file.getId()).getBody().getText(); }

function importLesson_(lesson, folder, qFile, sFile) {
  const qText = docText_(qFile), sText = docText_(sFile);
  const parsed = parseQuestions_(qText);
  const sents = parseScript_(sText);
  const items = buildItems_(parsed.items, sents);
  const checks = autoCheck_(parsed.items, items, sents);
  const review = geminiReview_(qText, sText);
  writeReviewDoc_(folder, lesson, review, checks);

  const bank = sheet_(SH.BANK);
  const old = rows_(SH.BANK);
  for (let i = old.length - 1; i >= 0; i--) if (String(old[i][0]) === lesson) bank.deleteRow(i + 2);
  const out = items.map(it => [lesson, it.id, it.type, it.stem || '', JSON.stringify(it.options || []), it.answer, it.expl,
    it.sentence, it.wrong || '', it.point || '', it.clue || '', JSON.stringify({ errPos: it.errPos, fine: it.fine, choices: it.choices, clueRanges: it.clueRanges, sentence2: it.sentence2, errPos2: it.errPos2, clueRanges2: it.clueRanges2 })]);
  if (out.length) bank.getRange(bank.getLastRow() + 1, 1, out.length, out[0].length).setValues(out);

  const ls = sheet_(SH.LESSON);
  const lrows = rows_(SH.LESSON);
  let row = -1;
  lrows.forEach((r, i) => { if (String(r[0]) === lesson) row = i + 2; });
  const exam = row > 0 ? lrows[row - 2][2] : '';
  const vals = [lesson, parsed.name || lesson, exam, '待確認', now_(), checks.length ? checks.join('\n') : '無', review.text];
  if (row > 0) ls.getRange(row, 1, 1, vals.length).setValues([vals]);
  else ls.appendRow(vals);
  return { lesson: lesson, count: items.length, checks: checks.length };
}

function notify_(lessons) {
  try {
    const url = ScriptApp.getService().getUrl();
    const body = '已匯入：' + lessons.join('、') + '\n請到教師看板看自動檢查與 Gemini 審稿，確認後按「發布」。\n' + (url ? url + '?page=teacher' : '（尚未部署網頁）');
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '國文基本功：' + lessons.join('、') + ' 待確認發布', body);
  } catch (err) {}
}

/* ========== 解析題目與稿件 ========== */

function field_(parts, key) {
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    if (p.indexOf(key + '：') === 0) return p.slice(key.length + 1).trim();
  }
  return '';
}

function parseQuestions_(text) {
  const lines = String(text).split(/\r?\n/).map(s => s.trim()).filter(String);
  let sec = '', idioms = [], name = '';
  const items = [];
  lines.forEach(line => {
    if (!name) { const m0 = line.match(/^L\d+\s*(.+?)｜/); if (m0) name = m0[1].trim(); }
    const hs = line.match(/^【(字形|字音|字義|成語)】/);
    if (hs) {
      sec = hs[1];
      if (sec === '成語') { const mi = line.match(/「([^」]+)」/); if (mi) idioms = mi[1].split('、').map(s => s.trim()).filter(String); }
      return;
    }
    const mq = line.match(/^Q(\d+)｜(.*)$/);
    if (!mq || !sec) return;
    const id = 'Q' + ('0' + Number(mq[1])).slice(-2);
    const body = mq[2];
    const parts = body.split('｜');
    const expl = field_(parts, '詳解');
    if (sec === '字形') {
      const mw = body.match(/錯字版「([^」]+)」/);
      const mf = body.match(/正確的「([^」]+)」/);
      items.push({ id: id, type: '字形', point: field_(parts, '考點'), wrong: mw ? mw[1] : (mf ? mf[1] : ''), fine: !mw && !!mf, correct: field_(parts, '正'), expl: expl });
    } else if (sec === '成語') {
      items.push({ id: id, type: '成語', answer: field_(parts, '答'), clue: field_(parts, '稿件須含線索'), options: idioms.slice(), expl: expl });
    } else {
      const m = parts[0].match(/^(.*?)[：:]\s*\(A\)\s*(.*?)\s*\(B\)\s*(.*?)\s*\(C\)\s*(.*?)\s*\(D\)\s*(.*)$/);
      if (!m) return;
      const letter = field_(parts, '答').replace(/[^A-D]/g, '');
      items.push({ id: id, type: sec, stem: m[1].trim(), options: [m[2], m[3], m[4], m[5]].map(s => s.trim()), answer: 'ABCD'.indexOf(letter), expl: expl });
    }
  });
  return { name: name, items: items };
}

function parseScript_(text) {
  const map = {};
  String(text).split(/\r?\n/).forEach(line => {
    const m = line.trim().match(/^Q(\d+)\s*[｜|]\s*(.+)$/);
    if (!m) return;
    const parts = m[2].split(/[｜|]/).map(x => x.trim()).filter(String);
    map['Q' + ('0' + Number(m[1])).slice(-2)] = [parts[0] || '', parts[1] || ''];
  });
  return map;
}

function errIndex_(point, wrong, correct) {
  for (let i = 0; i < wrong.length; i++) {
    const cand = wrong.slice(0, i) + correct + wrong.slice(i + 1);
    if (point.indexOf(cand) >= 0 && cand !== wrong) return i;
  }
  for (let i = 0; i < wrong.length; i++) if (point.indexOf(wrong[i]) < 0) return i;
  return 0;
}

function buildItems_(list, sents) {
  const pool = [];
  list.forEach(q => {
    if (q.type !== '字形' || q.fine || !q.wrong || !q.correct) return;
    pool.push(q.correct, q.wrong[errIndex_(q.point, q.wrong, q.correct)]);
  });
  const clueOf = (q, sen) => {
    const out = [];
    String(q.clue || '').split(/[、，,]/).map(s => s.trim()).filter(String).forEach(part => {
      const at = sen.indexOf(part);
      if (at >= 0) out.push([at, at + part.length]);
    });
    return out;
  };
  return list.map(q => {
    const it = Object.assign({}, q);
    const pair = sents[q.id] || ['', ''];
    it.sentence = pair[0];
    it.sentence2 = pair[1];
    if (q.type === '字形') {
      it.errPos = -1;
      it.errPos2 = -1;
      it.choices = [];
      if (!q.fine && q.wrong && q.correct) {
        const k = errIndex_(q.point, q.wrong, q.correct);
        const at = it.sentence.indexOf(q.wrong);
        it.errPos = at >= 0 ? at + k : -1;
        const at2 = it.sentence2.indexOf(q.wrong);
        it.errPos2 = at2 >= 0 ? at2 + k : -1;
        const wc = q.wrong[k];
        const set = [q.correct, wc];
        const others = pool.filter(c => set.indexOf(c) < 0 && /[一-鿿]/.test(c) && q.point.indexOf(c) < 0);
        while (set.length < 4 && others.length) set.push(others.splice(Math.floor(Math.random() * others.length), 1)[0]);
        it.choices = set;
      }
      it.answer = q.fine ? '確認無誤' : q.correct;
    }
    if (q.type === '成語') {
      it.clueRanges = clueOf(q, it.sentence);
      it.clueRanges2 = clueOf(q, it.sentence2);
    }
    return it;
  });
}

function autoCheck_(list, items, sents) {
  const out = [];
  items.forEach(it => {
    if (!it.sentence) { out.push(it.id + '：稿件沒有這一題的句子'); return; }
    if (it.type === '字形') {
      if (it.fine && it.sentence.indexOf(it.wrong) < 0) out.push(it.id + '：稿件句沒有出現「' + it.wrong + '」');
      if (!it.fine && it.errPos < 0) out.push(it.id + '：稿件句沒有出現錯字版「' + it.wrong + '」');
      if (!it.fine && it.choices.length < 4) out.push(it.id + '：改正選項不足四個');
    }
    if (it.type === '成語' && !it.clueRanges.length) out.push(it.id + '：稿件句找不到線索「' + it.clue + '」，遊戲會略過點線索的步驟');
    if ((it.type === '字音' || it.type === '字義') && (it.answer < 0 || it.options.length !== 4)) out.push(it.id + '：選項或答案格式無法辨識');
    if (!it.sentence2) { out.push(it.id + '：沒有換情境句，總校會沿用原句'); return; }
    if (it.type === '字形' && it.fine && it.sentence2.indexOf(it.wrong) < 0) out.push(it.id + '：換情境句沒有出現「' + it.wrong + '」');
    if (it.type === '字形' && !it.fine && it.errPos2 < 0) out.push(it.id + '：換情境句沒有出現錯字版「' + it.wrong + '」');
    if (it.type === '成語' && !it.clueRanges2.length) out.push(it.id + '：換情境句找不到線索「' + it.clue + '」');
  });
  Object.keys(sents).forEach(id => { if (!items.some(it => it.id === id)) out.push(id + '：稿件多出這一句，題目沒有對應'); });
  return out;
}

/* ========== Gemini 審稿 ========== */

function geminiReview_(qText, sText) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return { ok: false, text: '尚未設定 GEMINI_API_KEY，未審稿。' };
  const model = String(getSetting_('GEMINI_MODEL') || 'gemini-flash-latest').trim();
  const prompt = [
    '你是高中國文教材的審稿員。以下是一份「題目」與一份「稿件」。稿件每題有兩句（用「｜」分開）：第一句用於練習，第二句是換情境的複習句，都用在古代書坊校書情境的遊戲中。',
    '請逐題檢查：',
    '1. 字形題：兩句是否都確實出現題目指定的錯字版（或「確認無誤」題的正確寫法）。',
    '2. 成語題：兩句是否都含有題目指定的線索，且情境符合該成語。',
    '3. 兩句是否通順、第二句是否真的換了情境而非改寫第一句、有無常識或史實錯誤、是否不當洩漏該題答案。',
    '4. 題目本身：字音、字形依教育部標準是否正確；答案與詳解是否有誤。',
    '只列出有問題的題目。用繁體中文、臺灣用語。',
    '只輸出 JSON：{"summary":"一句總評","issues":[{"q":"Q01","level":"高或低","issue":"問題與建議改法"}]}',
    '', '【題目】', qText, '', '【稿件】', sText
  ].join('\n');
  try {
    const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true,
      payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } })
    });
    if (res.getResponseCode() !== 200) return { ok: false, text: 'Gemini 審稿失敗（' + res.getResponseCode() + '）：' + res.getContentText().slice(0, 300) };
    const data = JSON.parse(res.getContentText());
    const raw = data.candidates[0].content.parts.map(p => p.text || '').join('');
    const j = JSON.parse(raw);
    const lines = [j.summary || ''];
    (j.issues || []).forEach(x => lines.push('？' + x.q + '（' + (x.level || '') + '）' + x.issue));
    if (!(j.issues || []).length) lines.push('沒有發現問題。');
    return { ok: true, text: lines.filter(String).join('\n') };
  } catch (err) {
    return { ok: false, text: 'Gemini 審稿失敗：' + err.message };
  }
}

function writeReviewDoc_(folder, lesson, review, checks) {
  try {
    const old = folder.getFilesByName('03 審稿');
    while (old.hasNext()) old.next().setTrashed(true);
    const doc = DocumentApp.create('03 審稿');
    const b = doc.getBody();
    b.appendParagraph(lesson + '｜03 審稿（' + now_() + '）');
    b.appendParagraph('【自動檢查】');
    b.appendParagraph(checks.length ? checks.join('\n') : '無');
    b.appendParagraph('【Gemini 審稿】');
    b.appendParagraph(review.text);
    doc.saveAndClose();
    DriveApp.getFileById(doc.getId()).moveTo(folder);
  } catch (err) {}
}

/* ========== 學生 API ========== */

function auth_(cred) {
  if (!cred) throw new Error('請重新登入。');
  const cls = String(cred.cls || '').trim(), seat = Number(cred.seat), pin = String(cred.pin || '').trim();
  const ok = rows_(SH.ROSTER).some(r => String(r[0]).trim() === cls && Number(r[1]) === seat && String(r[2]).trim().slice(-4) === pin && pin.length === 4);
  if (!ok) throw new Error('班級、座號或身分證末四碼不正確。');
  return { cls: cls, seat: seat };
}

function publishedLessons_() {
  return rows_(SH.LESSON).filter(r => String(r[3]) === '已發布')
    .map(r => ({ lesson: String(r[0]), name: String(r[1]), exam: String(r[2]) }))
    .sort((a, b) => lessonNum_(a.lesson) - lessonNum_(b.lesson));
}

function progRow_(u, lesson) {
  const v = rows_(SH.PROG);
  for (let i = 0; i < v.length; i++) if (String(v[i][0]) === u.cls && Number(v[i][1]) === u.seat && String(v[i][2]) === lesson) return { row: i + 2, data: v[i] };
  return null;
}

function api_login(cred) {
  try {
    const u = auth_(cred);
    const prog = {};
    rows_(SH.PROG).forEach(r => { if (String(r[0]) === u.cls && Number(r[1]) === u.seat) prog[String(r[2])] = { done: r[3] === true || String(r[3]) === 'TRUE', boss: Number(r[4]) || 0, started: true }; });
    const lessons = publishedLessons_().map(l => Object.assign(l, prog[l.lesson] || { done: false, boss: 0, started: false }));
    const exams = rows_(SH.EXAM).filter(r => r[2] === true || String(r[2]) === 'TRUE').map(r => ({ exam: String(r[0]), n: Number(r[1]) || 30 }));
    return { ok: true, cls: u.cls, seat: u.seat, lessons: lessons, exams: exams };
  } catch (err) { return { error: err.message }; }
}

function itemsOf_(lessons) {
  const want = {};
  lessons.forEach(l => { want[l] = true; });
  return rows_(SH.BANK).filter(r => want[String(r[0])]).map(r => {
    let extra = {};
    try { extra = JSON.parse(r[11] || '{}'); } catch (e) {}
    let options = [];
    try { options = JSON.parse(r[4] || '[]'); } catch (e) {}
    const type = String(r[2]);
    let answer = r[5];
    if (type === '字音' || type === '字義') answer = Number(answer);
    return { lesson: String(r[0]), id: String(r[1]), type: type, stem: String(r[3]), options: options, answer: answer, expl: String(r[6]),
      sentence: String(r[7]), wrong: String(r[8]), point: String(r[9]), clue: String(r[10]),
      errPos: extra.errPos, fine: !!extra.fine, choices: extra.choices || [], clueRanges: extra.clueRanges || [],
      sentence2: extra.sentence2 || '', errPos2: extra.errPos2, clueRanges2: extra.clueRanges2 || [] };
  });
}

function api_lesson(cred, lesson) {
  try {
    const u = auth_(cred);
    if (!publishedLessons_().some(l => l.lesson === lesson)) throw new Error('這一課尚未開放。');
    const info = publishedLessons_().filter(l => l.lesson === lesson)[0];
    const p = progRow_(u, lesson);
    let prog = null;
    if (p) { try { prog = JSON.parse(p.data[6] || 'null'); } catch (e) {} }
    return { ok: true, lesson: lesson, name: info.name, items: itemsOf_([lesson]), prog: prog,
      bossN: Number(getSetting_('總校題數')) || 12, pass: Number(getSetting_('總校門檻')) || 0.8 };
  } catch (err) { return { error: err.message }; }
}

function api_save(cred, lesson, prog) {
  const lock = LockService.getScriptLock();
  try {
    const u = auth_(cred);
    lock.waitLock(10000);
    const vals = [u.cls, u.seat, lesson, !!prog.done, Number(prog.boss) || 0, now_(), JSON.stringify(prog)];
    const p = progRow_(u, lesson);
    const sh = sheet_(SH.PROG);
    if (p) sh.getRange(p.row, 1, 1, vals.length).setValues([vals]);
    else sh.appendRow(vals);
    return { ok: true };
  } catch (err) { return { error: err.message }; }
  finally { try { lock.releaseLock(); } catch (e) {} }
}

function api_exam(cred, exam) {
  try {
    auth_(cred);
    const ex = rows_(SH.EXAM).filter(r => String(r[0]) === exam && (r[2] === true || String(r[2]) === 'TRUE'))[0];
    if (!ex) throw new Error('這份統整考尚未開放。');
    const lessons = publishedLessons_().filter(l => l.exam === exam).map(l => l.lesson);
    if (!lessons.length) throw new Error('這次段考還沒有已發布的課次。');
    const all = itemsOf_(lessons);
    const n = Math.min(Number(ex[1]) || 30, all.length);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = all[i]; all[i] = all[j]; all[j] = t; }
    return { ok: true, exam: exam, lessons: lessons, items: all.slice(0, n) };
  } catch (err) { return { error: err.message }; }
}

function api_examSubmit(cred, exam, right, total) {
  try {
    const u = auth_(cred);
    const t = Number(total) || 0, r = Number(right) || 0;
    sheet_(SH.SCORE).appendRow([now_(), u.cls, u.seat, exam, r, t, t ? Math.round(r / t * 100) : 0]);
    return { ok: true };
  } catch (err) { return { error: err.message }; }
}

/* ========== 教師 API ========== */

function tAuth_(pw) {
  if (String(pw || '') !== String(getSetting_('教師密碼'))) throw new Error('密碼不正確。');
}

function t_overview(pw) {
  try {
    tAuth_(pw);
    const lessons = rows_(SH.LESSON).map(r => ({ lesson: String(r[0]), name: String(r[1]), exam: String(r[2]), status: String(r[3]), at: String(r[4]), check: String(r[5]), review: String(r[6]) }))
      .sort((a, b) => lessonNum_(a.lesson) - lessonNum_(b.lesson));
    const roster = rows_(SH.ROSTER).map(r => ({ cls: String(r[0]).trim(), seat: Number(r[1]) })).filter(r => r.cls && r.seat);
    const prog = {};
    rows_(SH.PROG).forEach(r => { prog[String(r[0]) + '-' + Number(r[1]) + '-' + String(r[2])] = { done: r[3] === true || String(r[3]) === 'TRUE', boss: Number(r[4]) || 0 }; });
    const exams = rows_(SH.EXAM).map(r => ({ exam: String(r[0]), n: Number(r[1]) || 30, open: r[2] === true || String(r[2]) === 'TRUE' }));
    const best = {};
    rows_(SH.SCORE).forEach(r => { const k = String(r[3]) + '-' + String(r[1]) + '-' + Number(r[2]); best[k] = Math.max(best[k] || 0, Number(r[6]) || 0); });
    return { ok: true, lessons: lessons, roster: roster, prog: prog, exams: exams, best: best, url: ScriptApp.getService().getUrl() || '' };
  } catch (err) { return { error: err.message }; }
}

function t_preview(pw, lesson) {
  try { tAuth_(pw); return { ok: true, items: itemsOf_([lesson]) }; } catch (err) { return { error: err.message }; }
}

function setLessonCol_(lesson, col, value) {
  const v = rows_(SH.LESSON);
  for (let i = 0; i < v.length; i++) if (String(v[i][0]) === lesson) { sheet_(SH.LESSON).getRange(i + 2, col).setValue(value); return true; }
  throw new Error('找不到課次 ' + lesson);
}

function t_publish(pw, lesson, on) {
  try { tAuth_(pw); setLessonCol_(lesson, 4, on ? '已發布' : '待確認'); return { ok: true }; } catch (err) { return { error: err.message }; }
}

function t_setExam(pw, lesson, exam) {
  try { tAuth_(pw); setLessonCol_(lesson, 3, String(exam || '').trim()); return { ok: true }; } catch (err) { return { error: err.message }; }
}

function t_reimport(pw, lesson) {
  try {
    tAuth_(pw);
    const root = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID);
    const it = root.getFoldersByName(lesson);
    if (!it.hasNext()) throw new Error('找不到資料夾 ' + lesson);
    const f = it.next();
    const q = findDoc_(f, '01 題目'), s = findDoc_(f, '02 稿件');
    if (!q || !s) throw new Error('資料夾裡缺少「01 題目」或「02 稿件」。');
    const r = importLesson_(lesson, f, q, s);
    return { ok: true, msg: lesson + ' 已重新匯入 ' + r.count + ' 題，狀態改為待確認。' };
  } catch (err) { return { error: err.message }; }
}

function t_check(pw) {
  try { tAuth_(pw); const got = checkNewLessons(); return { ok: true, msg: got.length ? '已匯入：' + got.join('、') : '沒有新的課次（需要 01 題目與 02 稿件都在 L○ 資料夾裡）。' }; }
  catch (err) { return { error: err.message }; }
}

function t_saveExam(pw, exam, n, open) {
  try {
    tAuth_(pw);
    exam = String(exam || '').trim();
    if (!exam) throw new Error('請填段考名稱。');
    const v = rows_(SH.EXAM), sh = sheet_(SH.EXAM);
    for (let i = 0; i < v.length; i++) if (String(v[i][0]) === exam) { sh.getRange(i + 2, 1, 1, 3).setValues([[exam, Number(n) || 30, !!open]]); return { ok: true }; }
    sh.appendRow([exam, Number(n) || 30, !!open]);
    return { ok: true };
  } catch (err) { return { error: err.message }; }
}

function t_clearCache(pw) {
  try {
    tAuth_(pw);
    const cache = CacheService.getScriptCache();
    ['index', 'teacher'].forEach(n => { const k = ['html_' + n + '_n']; for (let i = 0; i < 5; i++) k.push('html_' + n + '_' + i); cache.removeAll(k); });
    return { ok: true, msg: '已清除網頁快取，重新整理即可看到最新版。' };
  } catch (err) { return { error: err.message }; }
}
