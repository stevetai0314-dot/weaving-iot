// 在 Node 模擬 Google 試算表、雲端硬碟，跑真正的 Code.gs
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function (file = path.join(__dirname, '../gas/Code.gs')) {
  const sheets = {}, files = {}, props = {}, answers = [], alerts = [];
  let id = 0, now = Date.now();
  const mk = name => {
    const d = []; let max = 1000;
    return {
      d, getLastRow: () => { let n = d.length; while (n && (d[n - 1] || []).every(x => x === '' || x == null)) n--; return n; },
      getMaxRows: () => max, insertRowsAfter: (r, n) => { max += n; }, setFrozenRows() {},
      deleteRows(r, n) { if (n >= max - 1) throw Error('不能刪光'); d.splice(r - 1, n); max -= n; },
      getRange(r, c, nr = 1, nc = 1) {
        if (nr < 1 || r + nr - 1 > max) throw Error('範圍超出 ' + name + ' ' + r + ' ' + nr);
        const g = {
          fmt: null, setNumberFormat(f) { return g; }, setFontWeight: () => g,
          setValues(v) { if (v.length !== nr || v.some(x => x.length !== nc)) throw Error('大小不合'); v.forEach((row, i) => row.forEach((x, j) => { const R = d[r - 1 + i] = d[r - 1 + i] || []; if (typeof x === 'string' && x.length > 50000) throw Error('太長'); if (x === undefined || Number.isNaN(x)) throw Error('壞值'); R[c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : typeof x === 'string' && x[0] === '=' ? '#公式' : x; })); return g; },
          getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((d[r - 1 + i] || [])[c - 1 + j] ?? ''))),
          clearContent() { for (let i = 0; i < nr; i++) d[r - 1 + i] = []; }
        };
        return g;
      }
    };
  };
  const ui = { prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => answers.shift() }), ButtonSet: {}, Button: { OK: 'OK' }, alert: x => alerts.push(x) };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const ctx = {
    Date: D, console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = mk(n) }), flush() {}, getUi: () => ui },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { sleep() {}, formatDate: d => new Date(+d + 7 * 36e5).toISOString().slice(0, 19).replace('T', ' '), base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => Buffer.from(s, 'base64'), newBlob: (b, t, n) => ({ b, n }) },
    DriveApp: { createFolder: () => ({ getId: () => 'dir' }), getFolderById: () => ({ createFile: x => { const k = 'f' + ++id; files[k] = x; return { getId: () => k }; } }), getFileById: k => ({ getBlob: () => ({ getBytes: () => files[k].b }) }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: s => ({ s, setMimeType() { return this; } }) }
  };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  return { ctx, sheets, files, props, alerts, setNow: t => { now = Date.parse(t); }, setup: (v, e) => { answers.push(v, e); ctx.setup(); }, raw: b => ctx.doPost({ postData: { contents: b } }).s, post: b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).s) };
};
