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
