// 組出 index.html（公開網頁）、gas/Code.gs；private/ 有題目時另外組一份要貼到 Apps Script 的檔
const fs = require('fs'), rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const put = (f, t) => fs.writeFileSync(__dirname + '/' + f, t), sub = (t, a, b) => { if (!t.includes(a)) throw Error(a); return t.replace(a, () => b); };
const shared = rd('src/shared.js');
put('index.html', sub(sub(rd('src/app.html'), '/*SHARED*/', shared), '/*NET*/', rd('src/net.js')));
put('config.js', rd('src/config.js'));
const gs = rd('src/Code.js') + '\n' + shared;
fs.mkdirSync(__dirname + '/gas', { recursive: true });
put('gas/Code.gs', gs);
if (fs.existsSync(__dirname + '/private/seed.json')) put('private/貼到AppsScript.gs', gs.replace(/\/\*SEED\*\/.*?\/\*END\*\//, () => rd('private/seed.json').trim()));
