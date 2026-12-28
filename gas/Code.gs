/**
 * 機聯網網頁工具 — 後端（Google Apps Script，綁在 Google 表上）
 * 只負責：檢查密碼、讀寫 Google 表、把機聯網檔存進雲端硬碟。開機率等計算都在網頁。
 * 第一次使用：重新整理 Google 表 → 上方選單「機聯網工具」→「第一次設定」
 */
const TZ = 'Asia/Ho_Chi_Minh';
const SEED = /*SEED*/{ qs: [], fields: [] }/*END*/;
const TABLES = {
  map: ['對照表', ['聯網盒編號', '機台號', '課別', '開始日期']],
  plan: ['開機計畫（勿手改）', ['日期', '內容']],
  log: ['修改紀錄', ['時間', '計畫日期', '改了什麼']],
  names: ['停機代碼', ['代碼', '名稱']],
  qs: ['待問問題', ['代號', '問題', '問誰', '怎麼確認', '答案']],
  fields: ['欄位說明', ['欄位', '解讀', '把握', '根據']],
  days: ['資料檔', ['日期', '檔案ID', '版本', '筆數', '機台數', '上傳時間']],
  boxes: ['聯網盒', ['編號', '最早有資料']],
  sum: ['每班結果', ['資料日期', '班別日期', '班別', '時段', '聯網盒', '開機分', '停機分', '停機次數', '緯數', '更新時間']]
};
const NUM = { sum: [6, 4] }; // 每班結果從第 6 欄起 4 欄是數字，其他一律純文字

function nowMs_() { return Date.now(); }
function props_() { return PropertiesService.getScriptProperties(); }
function stamp_(t) { return Utilities.formatDate(new Date(t), TZ, 'yyyy-MM-dd HH:mm:ss'); }

// ---------- 入口 ----------
function doGet() { return ContentService.createTextOutput('機聯網工具後端運作中'); }
function doPost(e) {
  let res;
  try {
    const b = JSON.parse(e.postData.contents);
    const P = props_(), view = P.getProperty('VIEW_PW'), edit = P.getProperty('EDIT_PW');
    if (!view || !edit) res = { ok: false, error: '還沒做「第一次設定」' };
    else if (String(b.pw || '') !== view) { Utilities.sleep(1000); res = { ok: false, auth: 'view', error: '查看密碼不對' }; }
    else {
      const editOk = String(b.epw || '') === edit;
      if (b.action === 'state') res = { ok: true, state: state_(b.full) };
      else if (b.action === 'unlock') { if (!editOk) Utilities.sleep(1000); res = editOk ? { ok: true } : { ok: false, auth: 'edit', error: '密碼不對' }; }
      else if (b.action === 'edit') res = edit_(b, editOk);
      else if (b.action === 'data') res = data_(b);
      else if (b.action === 'upload') res = locked_(() => upload_(b));
      else res = { ok: false, error: '不認得的要求' };
    }
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function locked_(f) {
  const l = LockService.getScriptLock();
  l.waitLock(30000);
  try { const r = f(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}

// ---------- 讀寫表 ----------
function sheet_(k) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABLES[k][0]);
  if (!s) throw new Error('找不到分頁「' + TABLES[k][0] + '」，請重做第一次設定');
  return s;
}
function rows_(k) {
  const s = sheet_(k), n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, TABLES[k][1].length).getDisplayValues().filter(r => r.some(x => x !== '')).map(r => r.map(x => x.replace(/^'(?=[=+'])/, ''))) : [];
}
// 開頭是 = 或 + 的字當文字存，不要變成公式
function text_(v) { return typeof v === 'number' ? v : /^[=+']/.test(v) ? "'" + v : v; }
function put_(k, row, data) {
  if (!data.length) return;
  const s = sheet_(k), w = TABLES[k][1].length, need = row + data.length - 1;
  if (s.getMaxRows() < need) s.insertRowsAfter(s.getMaxRows(), need - s.getMaxRows() + 1);
  const g = s.getRange(row, 1, data.length, w).setNumberFormat('@');
  if (NUM[k]) s.getRange(row, NUM[k][0], data.length, NUM[k][1]).setNumberFormat('General');
  g.setValues(data.map(r => r.map(text_)));
}
function write_(k, data) {
  const s = sheet_(k), old = s.getLastRow();
  put_(k, 2, data);
  if (old > data.length + 1) s.getRange(data.length + 2, 1, old - data.length - 1, TABLES[k][1].length).clearContent();
}
// 有人直接在表上打 2026/1/5 也看得懂
function day_(v) { const m = String(v).match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/); return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : String(v); }

function read_() {
  const S = { map: [], plan: {}, log: [], ans: {}, names: {} };
  rows_('map').forEach(r => { const m = { box: norm(r[0]), mc: norm(r[1]), dept: r[2], from: day_(r[3]) }; if (m.box && isDay(m.from)) S.map.push(m); });
  rows_('plan').forEach(r => { S.plan[r[0]] = JSON.parse(r[1]); });
  S.log = rows_('log').map(r => ({ t: Date.parse(r[0].replace(' ', 'T') + '+07:00') || 0, day: r[1], txt: r[2] }));
  rows_('names').forEach(r => { S.names[r[0]] = r[1]; });
  S.qs = rows_('qs'); S.qs.forEach(r => { r[0] = r[0] || r[1]; if (r[4]) S.ans[r[0]] = r[4]; });
  return S;
}
function state_(full, S) {
  S = S || read_();
  const boxes = {};
  rows_('boxes').forEach(r => { boxes[r[0]] = r[1]; });
  return {
    map: S.map, plan: S.plan, ans: S.ans, names: S.names, logN: S.log.length, log: full ? S.log : S.log.slice(-300),
    qs: S.qs.map(r => r.slice(0, 4)), fields: rows_('fields'), boxes,
    days: rows_('days').map(r => ({ day: r[0], ver: +r[2], n: +r[3], at: r[5] })), now: nowMs_()
  };
}
function edit_(b, editOk) {
  if (!Array.isArray(b.ops) || !b.ops.length) throw new Error('沒有要改的內容');
  if (!editOk && b.ops.some(o => !VIEW_OPS.includes(o.op))) return { ok: false, auth: 'edit', error: '修改密碼不對' };
  return locked_(() => {
    const S = read_(), was = JSON.stringify([S.map, S.plan, S.names, S.ans]), old = JSON.parse(was), n = S.log.length;
    applyOps(S, b.ops, nowMs_());
    const ch = (a, i) => JSON.stringify(a) !== JSON.stringify(old[i]);
    if (ch(S.map, 0)) write_('map', S.map.map(m => [m.box, m.mc, m.dept, m.from]));
    if (ch(S.plan, 1)) write_('plan', Object.keys(S.plan).sort().map(d => [d, JSON.stringify(S.plan[d])]));
    if (ch(S.names, 2)) write_('names', Object.keys(S.names).map(k => [k, S.names[k]]));
    if (ch(S.ans, 3)) write_('qs', S.qs.map(r => [r[0], r[1], r[2], r[3], S.ans[r[0]] || '']));
    if (S.log.length > n) put_('log', sheet_('log').getLastRow() + 1, S.log.slice(n).map(l => [stamp_(l.t), l.day, l.txt]));
    return { ok: true, state: state_(false, S) };
  });
}

// ---------- 機聯網檔 ----------
function data_(b) {
  const r = rows_('days').find(x => x[0] === b.day);
  if (!r) return { ok: false, error: b.day + ' 沒有資料' };
  return { ok: true, ver: +r[2], gz: Utilities.base64Encode(DriveApp.getFileById(r[1]).getBlob().getBytes()) };
}
function upload_(b) {
  if (!isDay(b.day)) throw new Error('資料日期不對');
  if (!/^H4sI/.test(b.gz || '') || !Array.isArray(b.rows) || !Array.isArray(b.boxes) || !b.boxes.length) throw new Error('上傳內容不完整');
  const days = rows_('days'), cur = days.find(r => r[0] === b.day), ver = cur ? +cur[2] : 0;
  if (ver !== +b.base) return { ok: false, conflict: true, error: '別人剛好也傳了這天' };
  const now = stamp_(nowMs_()), dir = DriveApp.getFolderById(props_().getProperty('FOLDER'));
  const file = dir.createFile(Utilities.newBlob(Utilities.base64Decode(b.gz), 'application/gzip', b.day + '_v' + (ver + 1) + '.jsonl.gz'));
  // 每班結果：整天換掉重寫
  const s = sheet_('sum'), last = s.getLastRow();
  if (last > 1) {
    const col = s.getRange(2, 1, last - 1, 1).getDisplayValues();
    for (let i = col.length - 1; i >= 0; i--) if (col[i][0] === b.day) {
      let a = i; while (a > 0 && col[a - 1][0] === b.day) a--;
      s.deleteRows(a + 2, i - a + 1); i = a;
    }
  }
  put_('sum', s.getLastRow() + 1, b.rows.map(r => [b.day, String(r[0]), String(r[1]), String(r[2]), String(r[3]), +r[4], +r[5], +r[6], +r[7], now]));
  const box = {}; rows_('boxes').forEach(r => { box[r[0]] = r[1]; });
  b.boxes.forEach(x => { x = String(x); if (!box[x] || b.day < box[x]) box[x] = b.day; });
  write_('boxes', Object.keys(box).sort().map(k => [k, box[k]]));
  // 最後才換索引，前面任何一步失敗都還是用舊檔
  const rec = [b.day, file.getId(), String(ver + 1), String(+b.n || 0), String(b.boxes.length), now];
  write_('days', days.filter(r => r[0] !== b.day).concat([rec]).sort((x, y) => x[0] < y[0] ? -1 : 1));
  return { ok: true, state: state_(false) };
}

// ---------- 選單 ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('機聯網工具').addItem('第一次設定', 'setup').addItem('改查看密碼', 'changeView').addItem('改修改密碼', 'changeEdit').addToUi();
}
function askPw_(key, title) {
  const ui = SpreadsheetApp.getUi(), r = ui.prompt(title, '至少 6 個字', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return false;
  const v = r.getResponseText().trim();
  if (v.length < 6) { ui.alert('太短，沒有改。'); return false; }
  props_().setProperty(key, v);
  return true;
}
function changeView() { if (askPw_('VIEW_PW', '設定「查看密碼」（給所有看報表的人）')) SpreadsheetApp.getUi().alert('查看密碼已改。'); }
function changeEdit() { if (askPw_('EDIT_PW', '設定「修改密碼」（只給填計畫的主管）')) SpreadsheetApp.getUi().alert('修改密碼已改。'); }
function makeSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach(k => {
    if (ss.getSheetByName(TABLES[k][0])) return;
    const s = ss.insertSheet(TABLES[k][0]);
    s.getRange(1, 1, 1, TABLES[k][1].length).setValues([TABLES[k][1]]).setFontWeight('bold');
    s.setFrozenRows(1);
    if (SEED[k]) put_(k, 2, SEED[k]);
  });
  if (!props_().getProperty('FOLDER')) props_().setProperty('FOLDER', DriveApp.createFolder('機聯網資料（網頁工具用，勿刪）').getId());
}
// 重複執行不會清掉已有的資料
function setup() {
  makeSheets_();
  const P = props_();
  if (!P.getProperty('VIEW_PW') && !askPw_('VIEW_PW', '設定「查看密碼」（給所有看報表的人）')) return;
  if (!P.getProperty('EDIT_PW') && !askPw_('EDIT_PW', '設定「修改密碼」（只給填計畫的主管）')) return;
  SpreadsheetApp.getUi().alert('設定完成。接著按「部署」→「新增部署作業」。');
}

// 網頁和 Apps Script 共用：開機計畫、對照表的修改規則（build.js 會放進兩邊）
const RE = { a: '沒排單', b: '改機', c: '保養', d: '沒人', 0: '其他' }, SN = ['A 班', 'B 班', 'C 班'], SH0 = [7, 15, 23];
const pv = c => c === '1' ? '要開' : !c || c === '-' ? '未填' : '不開：' + RE[c];
const norm = s => String(s == null ? '' : s).normalize('NFKC').trim().toUpperCase();
// 一律用越南時間，跟電腦或 Google 帳號的時區無關
const vnDay = t => new Date(t + 7 * 36e5).toISOString().slice(0, 10);
const slotStart = (day, i) => Date.parse(day + 'T00:00:00+07:00') + SH0[i] * 36e5;
const shiftDay = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && shiftDay(d, 0) === d;

function recOf(plan, day) {
  if (plan[day]) return { day, rec: plan[day] };
  const p = Object.keys(plan).filter(x => x < day).sort().pop();
  return p ? { day: p, rec: plan[p] } : null;
}
function own(plan, day, ok) {
  if (!plan[day]) { const r = recOf(plan, day); plan[day] = { m: r ? Object.assign({}, r.rec.m) : {}, l: {} }; }
  if (ok) plan[day].c = 1;
  return plan[day];
}
// 改過去的日子時先把隔天定住，才不會連後面的日子一起被改掉
function setPlan(plan, day, list, now) {
  const nx = shiftDay(day, 1);
  if (day < vnDay(now) && !plan[nx] && recOf(plan, nx)) own(plan, nx);
  const r = own(plan, day, true), out = [];
  for (const { mc, i, v } of list) {
    const s = (r.m[mc] || '---').split(''), old = s[i];
    if (old === v) continue;
    s[i] = v; r.m[mc] = s.join('');
    const k = mc + '|' + i, started = now >= slotStart(day, i);
    if (v === '1') delete r.l[k]; else if (started && (old === '1' || old === '-')) r.l[k] = 1;
    out.push({ mc, i, old, v, late: !!r.l[k], started });
  }
  return out;
}
function putMap(S, old, m) {
  const at = k => S.map.findIndex(x => x.box === k.box && x.from === k.from);
  const o = old ? at(old) : -1, same = at(m);
  if (o >= 0 && same >= 0 && same !== o) throw new Error('這個盒子同一天已經有一列');
  const was = (o >= 0 && S.map[o].mc) || m.box;
  if (o >= 0) S.map[o] = m; else if (same >= 0) S.map[same] = m; else S.map.push(m);
  // 先用盒子編號或舊機台號填過的計畫，跟著改名
  if (m.mc && was !== m.mc) for (const d in S.plan) if (d >= m.from) {
    const r = S.plan[d];
    if (!r.m[was] || r.m[m.mc]) continue;
    r.m[m.mc] = r.m[was]; delete r.m[was];
    for (let i = 0; i < 3; i++) if (r.l[was + '|' + i]) { r.l[m.mc + '|' + i] = 1; delete r.l[was + '|' + i]; }
  }
}
const VIEW_OPS = ['ans', 'code'];
function cleanMap(m) {
  const r = { box: norm(m.box), mc: norm(m.mc), dept: String(m.dept || ''), from: String(m.from) };
  if (!r.box || !isDay(r.from) || r.box.length > 40 || r.mc.length > 40) throw new Error('對照表內容不對：' + r.box);
  return r;
}
// S＝{map,plan,log,ans,names}。同一個動作重送一次不會多改
function applyOps(S, ops, now) {
  const note = (day, txt) => S.log.push({ t: now, day, txt });
  for (const o of ops) {
    if (o.op === 'plan') {
      if (!isDay(o.day) || !Array.isArray(o.list)) throw new Error('計畫日期不對');
      const list = o.list.map(x => ({ mc: norm(x.mc), i: +x.i, v: String(x.v) }));
      if (list.some(x => !x.mc || x.mc.length > 40 || ![0, 1, 2].includes(x.i) || !/^[-1abcd0]$/.test(x.v))) throw new Error('計畫內容不對');
      const C = setPlan(S.plan, o.day, list, now);
      if (!C.length) continue;
      if (o.what) note(o.day, String(o.what).slice(0, 200) + '，改了 ' + C.length + ' 個班');
      for (const c of C) if (!o.what || c.late) note(o.day, `${c.mc} ${SN[c.i]}：${pv(c.old)} → ${pv(c.v)}` + (c.late ? '（事後）' : ''));
    } else if (o.op === 'ok') {
      if (!isDay(o.day)) throw new Error('計畫日期不對');
      if (!recOf(S.plan, o.day) || (S.plan[o.day] && S.plan[o.day].c)) continue;
      own(S.plan, o.day, true); note(o.day, '確認這天的計畫');
    } else if (o.op === 'map') {
      let n = 0;
      for (const x of o.list) {
        const m = cleanMap(x), e = S.map.find(q => q.box === m.box && q.from === m.from);
        if (e && e.mc === m.mc && e.dept === m.dept) continue;
        putMap(S, o.old || null, m); n++;
        if (!o.what) note('', `對照表：${m.box} → ${m.mc || '未填'} 台，${m.from} 開始`);
      }
      if (o.what && n) note('', `${o.what} ${n} 列`);
    } else if (o.op === 'mapdel') {
      const m = S.map.find(x => x.box === o.box && x.from === o.from);
      if (!m) continue;
      S.map = S.map.filter(x => x !== m); note('', `對照表刪除：${m.box} → ${m.mc} 台`);
    } else if (o.op === 'restore') {
      const j = o.data;
      if (!j || j.kind !== 'iot-backup' || !Array.isArray(j.map) || !Array.isArray(j.log) || !j.plan || typeof j.plan !== 'object') throw new Error('不是這個工具的備份檔');
      const plan = {};
      for (const d of Object.keys(j.plan)) {
        const r = j.plan[d];
        if (!isDay(d) || !r || !r.m || Object.keys(r.m).some(k => !/^[-1abcd0]{3}$/.test(r.m[k]))) throw new Error('備份檔的計畫內容不對');
        plan[d] = { m: r.m, l: r.l || {} }; if (r.c) plan[d].c = 1;
      }
      S.map = j.map.map(cleanMap); S.plan = plan;
      const key = l => l.t + '|' + (l.day || '') + '|' + l.txt, seen = new Set(S.log.map(key));
      for (const l of j.log) if (+l.t && !seen.has(key(l))) S.log.push({ t: +l.t, day: String(l.day || ''), txt: String(l.txt) });
      for (const [k, v] of Object.entries(j.ans || {})) if (v) S.ans[k] = String(v);
      for (const [k, v] of Object.entries(j.names || {})) if (v) S.names[k] = String(v);
      note('', '讀回備份檔 ' + String(o.name || '').slice(0, 100));
    } else if (o.op === 'ans') S.ans[String(o.k)] = String(o.v).slice(0, 2000);
    else if (o.op === 'code') {
      if (!/^\d+$/.test(o.k)) throw new Error('停機代碼不對');
      S.names[o.k] = String(o.v).slice(0, 100);
    } else throw new Error('不認得的動作');
  }
}
