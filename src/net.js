// ---- 跟 Google 那邊來往 ----
let pw=localStorage.getItem('iot-pw')||'',epw='',srv={days:[],boxes:{}},pend=[],busy=false,uploading=false,store={},seq=0,lastSync=0;
const st=(t,retry)=>{$('st').textContent=t;$('retry').hidden=!retry};
async function api(action,x={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),180e3);let j;
 try{const r=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({...x,action,pw}),signal:c.signal});j=await r.json()}finally{clearTimeout(t)}
 if(!j.ok){const e=new Error(j.error);e.srv=true;e.auth=j.auth;e.conflict=j.conflict;throw e}return j}
const canon=()=>{const o=x=>Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1));return JSON.stringify([[...map].sort((a,b)=>a.box+a.from<b.box+b.from?-1:1).map(m=>[m.box,m.mc,m.dept,m.from]),Object.entries(o(plan)).map(([d,r])=>[d,!!r.c,o(r.m),o(r.l||{})]),o(names),o(ans)])};
// 換成 Google 表上的內容；內容一樣就不重畫，免得打斷正在填的人。回傳有沒有變
function adopt(s){const was=canon()+JSON.stringify([srv.boxes,QS,FIELDS]);map=s.map;plan=s.plan;log=s.log;logN=s.logN;ans=s.ans;names=s.names;QS=s.qs;FIELDS=s.fields;srv={days:s.days,boxes:s.boxes};lastSync=Date.now();
 const ch=was!==canon()+JSON.stringify([srv.boxes,QS,FIELDS]);if(ch){after();drawQ()}else drawLog();return ch}
// 先改畫面，再排隊存到 Google 表
function send(op){const S=JSON.parse(JSON.stringify({map,plan,log,ans,names}));try{applyOps(S,[op],Date.now())}catch(e){st('沒有改：'+e.message);return false}
 ({map,plan,log,ans,names}=S);pend.push(op);flush();return true}
async function flush(){if(busy||!pend.length)return;busy=true;st('儲存中…');const n=pend.length;
 try{const j=await api('edit',{ops:pend.slice(0,n),epw});pend.splice(0,n);if(!pend.length){adopt(j.state);st('已存到 Google 表 '+hm(Date.now()))}}
 catch(e){if(!e.srv||/lock|鎖定|timeout/i.test(e.message)){busy=false;st('還沒存進去（'+(e.srv?'有人正在存':'連不上網路')+'），先不要關掉這頁。',true);return}
  pend=[];if(e.auth==='edit'){epw='';open_=false}st('剛才的修改沒有存：'+e.message+'。畫面已改回 Google 表上的內容。');try{adopt((await api('state')).state)}catch(x){st('剛才的修改沒有存：'+e.message+'。請重新整理網頁。')}lockUI()}
 busy=false;flush()}
$('retry').onclick=flush;
addEventListener('beforeunload',e=>{if(pend.length||uploading)e.preventDefault()});
// 切回這一頁時，抓別人剛改的
document.addEventListener('visibilitychange',async()=>{if(document.hidden||$('app').hidden||pend.length||busy||uploading||Date.now()-lastSync<6e4)return;busy=true;try{const was=JSON.stringify(srv.days),j=await api('state');if(!pend.length){adopt(j.state);if(was!==JSON.stringify(srv.days))openDay(day||srv.days.at(-1)?.day)}}catch(e){}busy=false;flush()});
// ---- 機聯網檔：Google 雲端硬碟存壓縮檔，看過的留一份在瀏覽器，下次不用再抓 ----
const zip=async t=>new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const unzip=b=>new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
const b64=b=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.onerror=no;f.readAsDataURL(new Blob([b]))});
const ck=x=>`/iot-data/${x.day}/${x.ver}`,box_=()=>caches.open('iot-data').catch(()=>null);
async function dayText(x){const c=await box_(),h=await c?.match(ck(x));if(h)return unzip(await h.arrayBuffer());
 const j=await api('data',{day:x.day}),b=Uint8Array.from(atob(j.gz),q=>q.charCodeAt(0)),t=await unzip(b);
 if(c)try{for(const k of await c.keys())if(k.url.includes(`/iot-data/${x.day}/`))await c.delete(k);await c.put(ck({day:x.day,ver:j.ver}),new Response(b))}catch(e){}return t}
// 讀選的那天和前 7 天（日報要跟前一天、前 7 天比）
async function openDay(d){const me=++seq;if(!d){day='';recs=[];draw();drawPlan();drawMap();return}day=d;
 const W=srv.days.filter(x=>x.day<=d&&x.day>=shiftDay(d,-7)).reverse(),show=()=>{for(const k in store)if(!W.some(x=>x.day===k))delete store[k];recs=[...W].reverse().flatMap(x=>store[x.day]?.recs||[]);draw()};let bad=0,miss=[];
 for(const[i,x]of W.entries()){if(store[x.day]?.ver!==x.ver){$('msg').textContent=`讀取 ${x.day}…（${i+1}/${W.length}）`;try{const r=parse(await dayText(x));if(me!==seq)return;store[x.day]={ver:x.ver,recs:r.out};bad+=r.bad}catch(e){if(me!==seq)return;miss.push(x.day)}}if(i===Math.min(1,W.length-1))show()}
 show();$('msg').textContent=(miss.length?`${miss.join('、')} 讀不到，請重新整理再試。`:'')+(bad?`有 ${bad} 行看不懂，已略過。`:'')}
async function load(fs){if(uploading||!fs.length)return;uploading=true;const D={},done=[],same=[],fail=[];let bad=0;
 try{for(const f of fs)for(const l of(await f.text()).split(/\r?\n/)){if(!l.trim())continue;const r=parse(l);let d='';try{d=JSON.parse(l).time.slice(0,10)}catch(e){}if(r.bad||!r.out.length||!isDay(d)){bad++;continue}(D[d]??=new Set()).add(l.trim())}
  for(const d of Object.keys(D).sort()){$('msg').textContent=`上傳 ${d}…`;try{if(await upDay(d,D[d]))done.push(d);else same.push(d)}catch(e){fail.push(d+'（'+(e.srv?e.message:'連不上')+'）')}}
 }finally{uploading=false}
 if(done.length)await openDay(done.at(-1));
 $('msg').textContent=[done.length?'已上傳 '+done.join('、'):'',same.length?same.join('、')+' 之前就傳過，沒有新資料':'',fail.length?'沒傳成功：'+fail.join('、')+'，請再傳一次':'',bad?bad+' 行看不懂，已略過':'',!done.length&&!same.length&&!fail.length?'檔案裡沒有機聯網資料':''].filter(Boolean).join('；')}
// 同一天已經有資料就合在一起，只加不減
async function upDay(d,lines){for(let k=0;;k++){const cur=srv.days.find(x=>x.day===d),S=new Set(cur?(await dayText(cur)).split('\n').filter(Boolean):[]),n=S.size;lines.forEach(l=>S.add(l));if(S.size===n)return false;
 const L=[...S].map(l=>[JSON.parse(l).time,l]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(x=>x[1]),t=L.join('\n'),A=analyze(parse(t).out).filter(x=>x.day===d);
 try{const j=await api('upload',{day:d,base:cur?cur.ver:0,gz:await b64(await zip(t)),n:L.length,boxes:[...new Set(A.map(x=>x.dev))],rows:sumRows(A)});if(pend.length||busy)srv={days:j.state.days,boxes:j.state.boxes};else adopt(j.state);return true}
 catch(e){if(!e.conflict||k>2)throw e;srv.days=(await api('state')).state.days}}}
// ---- 登入 ----
async function start(){if(!API_URL){$('lmsg').textContent='還沒接上 Google 表（config.js 沒有填網址）。';return}if(!pw)return;$('lmsg').textContent='讀取中…';
 try{const j=await api('state');localStorage.setItem('iot-pw',pw);$('login').hidden=true;$('app').hidden=false;adopt(j.state);after();drawQ();await openDay(srv.days.at(-1)?.day)}
 catch(e){$('lmsg').textContent=e.srv?e.message:'連不上，請檢查網路後再試一次。';if(e.auth){pw='';localStorage.removeItem('iot-pw')}else $('lpw').value=pw}}
$('login').onsubmit=e=>{e.preventDefault();pw=$('lpw').value.trim();start()};
$('out').onclick=async()=>{if(pend.length||uploading){st('還有資料沒存完，先不要登出。');return}localStorage.removeItem('iot-pw');try{await caches.delete('iot-data')}catch(e){}location.reload()};
