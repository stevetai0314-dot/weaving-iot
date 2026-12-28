const A = require('assert'), zlib = require('zlib'), g = require('./gas_mock')();
const V = { pw: 'view123' }, E = { ...V, epw: 'edit123' };
A(!g.post({ action: 'state' }).ok);
g.setup('view123', 'edit123'); g.ctx.setup(); A.equal(g.alerts.length, 2);
g.setNow('2026-12-24T06:00:00+07:00');
A.equal(g.post({ action: 'state', pw: 'x' }).auth, 'view'); A.equal(g.post({ ...V, action: 'unlock', epw: 'no' }).auth, 'edit'); A(g.post({ ...E, action: 'unlock' }).ok);
const plan = (list, day = '2026-12-24') => ({ op: 'plan', day, list });
A.equal(g.post({ ...V, action: 'edit', ops: [plan([{ mc: '1', i: 0, v: '1' }])] }).auth, 'edit'); A.deepEqual(g.post({ ...V, action: 'state' }).state.plan, {});
let r = g.post({ ...E, action: 'edit', ops: [plan([0, 1, 2].map(i => ({ mc: 'BOX1', i, v: '1' })))] }); A.equal(r.state.plan['2026-12-24'].m.BOX1, '111');
r = g.post({ ...E, action: 'edit', ops: [plan([0, 1, 2].map(i => ({ mc: 'BOX1', i, v: '1' })))] }); A.equal(r.state.logN, 3); // 重送不多記
g.setNow('2026-12-24T14:59:00+07:00'); r = g.post({ ...E, action: 'edit', ops: [plan([{ mc: 'BOX1', i: 1, v: 'a' }])] }); A(!r.state.plan['2026-12-24'].l['BOX1|1']);
g.setNow('2026-12-24T15:00:00+07:00'); r = g.post({ ...E, action: 'edit', ops: [plan([{ mc: 'BOX1', i: 1, v: '1' }])] }); r = g.post({ ...E, action: 'edit', ops: [plan([{ mc: 'BOX1', i: 1, v: 'a' }])] }); A(r.state.plan['2026-12-24'].l['BOX1|1']); // 越南時間 15:00 起算事後
// 對照表：改名帶走計畫；重複不收；整批失敗不留一半
r = g.post({ ...E, action: 'edit', ops: [{ op: 'map', list: [{ box: 'box1', mc: '0075', dept: '織一', from: '2026-12-01' }] }] }); A.equal(r.state.plan['2026-12-24'].m['0075'], '1a1'); A.equal(r.state.map[0].mc, '0075');
r = g.post({ ...E, action: 'edit', ops: [{ op: 'map', list: [{ box: 'B2', mc: '76', from: '2026-12-01' }] }, { op: 'map', old: { box: 'B2', from: '2026-12-01' }, list: [{ box: 'BOX1', mc: '9', from: '2026-12-01' }] }] }); A(!r.ok); A.equal(g.post({ ...V, action: 'state' }).state.map.length, 1);
A(!g.post({ ...E, action: 'edit', ops: [plan([{ mc: '1', i: 5, v: '1' }])] }).ok);
// 代碼、答案只要查看密碼；公式當文字
g.sheets['待問問題'].d.push(['', '自己加的問題', '某人', '', '']);
r = g.post({ ...V, action: 'edit', ops: [{ op: 'ans', k: '自己加的問題', v: '=1+1' }, { op: 'code', k: '4', v: '勾毛紗' }] }); A.equal(r.state.ans['自己加的問題'], '=1+1'); A.equal(r.state.names['4'], '勾毛紗');
// 上傳
const up = (day, base, n = 2) => g.post({ ...V, action: 'upload', day, base, n, gz: zlib.gzipSync('x' + day + base).toString('base64'), boxes: ['BOX1'], rows: Array.from({ length: n }, () => [day, 'A 班', '07～15', 'BOX1', 400, 80, 3, 1000]) });
A(up('2026-12-24', 0).ok); A(up('2026-12-23', 0).ok); A(up('2026-12-24', 0).conflict); r = up('2026-12-24', 1, 5); A.deepEqual(r.state.days.map(d => [d.day, d.ver]), [['2026-12-23', 1], ['2026-12-24', 2]]);
const S = g.sheets['每班結果'].d.slice(1); A.equal(S.filter(x => x[0] === '2026-12-24').length, 5); A.equal(S.length, 7); A.equal(r.state.boxes.BOX1, '2026-12-23'); A.equal(Object.keys(g.files).length, 3);
A.equal(zlib.gunzipSync(Buffer.from(g.post({ ...V, action: 'data', day: '2026-12-24' }).gz, 'base64')).toString(), 'x2026-12-241');
// 備份來回
const full = g.post({ ...V, action: 'state', full: 1 }).state; r = g.post({ ...E, action: 'edit', ops: [{ op: 'mapdel', box: 'BOX1', from: '2026-12-01' }] }); A.equal(r.state.map.length, 0);
r = g.post({ ...E, action: 'edit', ops: [{ op: 'restore', name: 'a.json', data: { ...full, kind: 'iot-backup' } }] }); A.deepEqual(r.state.plan, full.plan); A.deepEqual(r.state.map, full.map); A.equal(r.state.logN, full.log.length + 2);
A(!g.post({ ...E, action: 'edit', ops: [{ op: 'restore', data: {} }] }).ok);
console.log('後端 ALL OK');
