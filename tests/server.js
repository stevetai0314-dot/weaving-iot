// 本機測試伺服器：網頁＋模擬的 Google 後端。node tests/server.js [port]
// S.open：測試時讓外面讀得到網頁變數
const http = require('http'), fs = require('fs'), path = require('path');
module.exports = function (port, gs) {
  const g = require('./gas_mock')(gs), S = { g, fail: 0, delay: 0, calls: [] };
  const srv = http.createServer((q, r) => {
    if (q.method === 'POST') { let b = []; q.on('data', x => b.push(x)).on('end', () => setTimeout(() => { b = Buffer.concat(b).toString(); S.calls.push([JSON.parse(b).action, b.length]); if (S.fail > 0) { S.fail--; r.writeHead(500); return r.end('<html>'); } r.end(g.raw(b)); }, S.delay)); return; }
    const f = q.url === '/' ? 'index.html' : q.url.slice(1).split('?')[0];
    if (f === 'config.js') { r.setHeader('content-type', 'text/javascript'); return r.end("window.API_URL='/exec'"); }
    try { r.setHeader('content-type', f.endsWith('html') ? 'text/html; charset=utf-8' : 'text/plain'); let t = fs.readFileSync(path.join(__dirname, '..', path.basename(f)), 'utf8'); if (S.open) t = t.replace(';else{\nlet recs', ';\nlet recs').replace(/\}\s*<\/script><\/body>/, '</script></body>'); r.end(t); } catch (e) { r.writeHead(404); r.end(); }
  }).listen(port);
  S.close = () => srv.close(); return S;
};
if (require.main === module) { const S = module.exports(+process.argv[2] || 8123); S.g.setup('view123', 'edit123'); console.log('http://localhost:' + (process.argv[2] || 8123) + ' 查看 view123 修改 edit123'); }
