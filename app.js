const io_=io(),$=id=>document.getElementById(id),app=$('app');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},put=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const SH=['★','☾','⬢','♥'];let screenMode=true;const arrow=m=>m>0?' ▲'+m:m<0?' ▼'+-m:'';const teamTable=t=>t?.length?'<h3>ترتيب الفرق (متوسط النقاط)</h3>'+table(t):'';
const NICK=['الصقر','النمر','الفارس','النجم','الشاهين','الليث'];const pic=u=>u?`<img class="pic" src="${esc(u)}" alt="">`:'';
let me=get('player',null),hostRoom=get('host',null),mode=location.hash==='#host'?'host':'play';
let qs=get('draft',[]),edit=-1,H={phase:'lobby'},L={list:[]},S=null,tick,muted=false,ac,last='';
const beep=(f,d=.12)=>{if(muted)return;ac=ac||new AudioContext();const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=.07;o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+d)};
$('mute').onclick=()=>{muted=!muted;$('mute').textContent=muted?'🔇':'🔊'};
function clock(q){clearInterval(tick);const end=Date.now()+q.left;let prev;const f=()=>{const s=Math.ceil(Math.max(0,q.paused?q.left:end-Date.now())/1000);if($('time'))$('time').textContent=s;if(s!==prev&&s<=5&&s>0&&!q.paused)beep(600,.05);prev=s};f();tick=setInterval(f,200)}
const table=t=>'<div class="box">'+t.map((x,i)=>`<div class="row"><span class="grow">${i+1}. ${esc(x[0])}${arrow(x[2])}</span><b>${x[1]}</b></div>`).join('')+'</div>';
const podium=t=>'<div class="pod">'+[1,0,2].filter(i=>t[i]).map(i=>`<div style="min-height:${[170,130,100][i]}px"><div class="big">${i+1}</div>${esc(t[i][0])}<br>${t[i][1]}</div>`).join('')+'</div>';
function confetti(){for(let i=0;i<60;i++){const e=document.createElement('i');e.className='fx a'+i%4;e.style.cssText=`left:${Math.random()*100}vw;animation-delay:${Math.random()}s`;document.body.append(e);setTimeout(()=>e.remove(),4500)}}

/* ── اللاعب ── */
function joinView(msg=''){
  const c=new URLSearchParams(location.search).get('room')||'';
  app.innerHTML=`<div class="box"><input id="code" placeholder="رمز الدعوة" inputmode="numeric" maxlength="6" value="${esc(c)}"><input id="name" placeholder="اسمك المستعار" maxlength="20"><button id="rnd">اسم عشوائي</button><input id="team" placeholder="اسم الفريق (اختياري)" maxlength="20"><button class="go" id="join">ادخل الغرفة</button><p>${esc(msg)}</p></div><a href="#host" style="color:var(--gold)">أنا المضيف، أنشئ غرفة</a>`;
  $('rnd').onclick=()=>$('name').value=NICK[Math.random()*NICK.length|0]+' '+(10+Math.random()*90|0);
  $('join').onclick=()=>join({code:$('code').value.trim(),name:$('name').value,team:$('team').value});
}
const join=d=>io_.emit('join',d,r=>{if(r.error){put('player',null);me=null;return joinView(r.error)}me=r;put('player',r)});
io_.on('kicked',()=>{put('player',null);me=null;joinView('أخرجك المضيف من الغرفة')});
io_.on('state',s=>{
  if(mode!=='play')return;S=s;clearInterval(tick);const m=s.me,key=s.phase+(s.q?.n||'');
  const stat=`<p>${esc(me?.name||'')} | نقاطك ${m.score} | ترتيبك ${m.rank}${arrow(m.move)}</p>`;
  if(s.phase==='lobby')app.innerHTML=stat+'<div class="box">أنت في الغرفة، انتظر بدء المضيف.</div>';
  if(s.phase==='ready')app.innerHTML=stat+`<div class="big">السؤال ${s.q.n} من ${s.q.of}<br>استعد!</div><h2>${esc(s.q.t)}</h2>`;
  if(s.phase==='question'){
    const q=s.q;
    app.innerHTML=`<p>السؤال ${q.n} من ${q.of}${q.d?' (نقاط مضاعفة)':''}${q.paused?' | متوقف مؤقتاً':''}</p><div class="big" id="time"></div><h2>${esc(q.t)}</h2>${pic(q.img)}<div class="ans">${q.o.map((o,i)=>`<button class="a${i}${m.picked===i?' picked':''}" data-i="${i}" ${m.picked!=null||q.paused?'disabled':''}>${SH[i]} ${esc(o)}</button>`).join('')}</div>`;
    app.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{app.querySelectorAll('[data-i]').forEach(x=>x.disabled=true);b.classList.add('picked');io_.emit('answer',{n:q.n,i:+b.dataset.i})});
    clock(q);
  }
  if(s.phase==='result'){
    app.innerHTML=stat+(s.poll?'<div class="box">شكراً لمشاركتك</div>':s.correct!=null?`<div class="box"><b>${m.pts?'إجابة صحيحة +'+m.pts:'لم تحصل على نقاط'}</b>${m.streak>1?' | سلسلة '+m.streak+' 🔥':''}<br>الصحيحة: ${esc(s.correct)}</div>`:'')+table(s.top)+teamTable(s.teams);
    if(last!==key)beep(m.pts?880:220,.3);
  }
  if(s.phase==='final'){app.innerHTML=stat+podium(s.top)+table(s.top)+teamTable(s.teams);if(last!==key)confetti()}
  last=key;
});

/* ── المضيف ── */
const cmd=(c,x)=>io_.emit('cmd',{c,...x});
function createRoom(){io_.emit('create',{},r=>{hostRoom=r;put('host',r);H={phase:'lobby'};L={list:[]};hostView()})}
function hostView(){
  if(!hostRoom){app.innerHTML='<button class="go" id="mk">أنشئ غرفة فعالية</button>';$('mk').onclick=createRoom;return}
  const link=location.origin+'/?room='+hostRoom.code;
  let h=`<div class="box"><div class="big">${['question','ready','result'].includes(H.phase)?'••••••':hostRoom.code}</div><div class="row"><button id="copy">انسخ رابط الدعوة</button><button id="lock">${L.locked?'افتح الغرفة':'أغلق الغرفة'}</button><button id="fresh">غرفة جديدة</button></div></div>`;
  if(H.phase==='question'||H.phase==='result'){
    h+=`<div class="box"><p>السؤال ${H.i+1} من ${H.total} | أجاب <span id="prog"></span></p><div class="big" id="time"></div><h2>${esc(H.q.t)}</h2>${pic(H.q.img)}${H.q.o.map((o,i)=>`<p>${SH[i]} ${esc(o)} ${H.show&&!qs[H.i]?.poll&&i===H.correct?'✅':''} ${H.dist?H.dist[i]:''}</p>${H.dist?`<div class="bar a${i}" style="width:${100*H.dist[i]/Math.max(1,...H.dist)}%"></div>`:''}`).join('')}<div class="row">`+
    (H.phase==='question'?`<button data-c="pause">${H.q.paused?'استئناف':'إيقاف مؤقت'}</button><button data-c="skip">تخطي</button><button data-c="show">أنهِ وأظهر الإجابة</button>`:`<button class="go" data-c="next">السؤال التالي</button><button data-c="show">${H.show?'أخفِ':'أظهر'} الإجابة</button>`)+`<button data-c="end">إنهاء الفعالية</button></div></div>`+(H.phase==='result'?table(H.top)+teamTable(H.teams):'');
  }
  if(H.phase==='ready')h+=`<div class="big">استعدوا!</div><h2>${esc(H.q.t)}</h2>${pic(H.q.img)}<button data-c="end">إنهاء الفعالية</button>`;
  if(H.phase==='final')h+=podium(H.top)+table(H.top)+teamTable(H.teams)+'<button id="rep">تنزيل التقرير (CSV)</button>';
  h+=`<div class="box"><b>اللاعبون: ${L.list.length}</b>${L.list.map(p=>`<div class="row"><span class="grow">${esc(p.name)}${p.on?'':' (منقطع)'}</span><button data-k="${p.id}">طرد</button><button data-k="${p.id}" data-b="1">حظر</button></div>`).join('')}</div>`;
  if(H.phase==='lobby'||H.phase==='final')h+=editor();
  app.innerHTML=h;
  $('copy').onclick=()=>navigator.clipboard.writeText(link).then(()=>$('copy').textContent='تم النسخ');
  $('lock').onclick=()=>cmd('lock');$('fresh').onclick=createRoom;
  app.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>cmd(b.dataset.c));
  app.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>cmd('kick',{id:b.dataset.k,ban:!!b.dataset.b}));
  if(H.q&&H.phase==='question')clock(H.q);
  if($('rep'))$('rep').onclick=report;
  if($('start'))bindEditor();
}
function report(){const c=v=>'"'+String(v).replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"';const out=[['السؤال','اللاعب','الإجابة','النتيجة','الثواني','نسبة الصحة']];(H.log||[]).forEach(q=>{const ok=Math.round(100*q.a.filter(a=>a[2]==='صح').length/(q.a.length||1));q.a.forEach(a=>out.push([q.t,...a,ok+'%']))});download('report.csv','\ufeff'+out.map(r=>r.map(c).join(',')).join('\n'))}
const draft=()=>{put('draft',qs);hostView()};
function editor(){
  const q=qs[edit]||{t:'',o:['','','',''],c:0,s:20,p:1000},tf=q.o.length===2,banks=get('banks',{});
  return `<div class="box"><b>${edit<0?'سؤال جديد':'تعديل السؤال '+(edit+1)}</b><input id="t" placeholder="نص السؤال" value="${esc(q.t)}"><input id="img" placeholder="رابط صورة للسؤال (اختياري، يبدأ بـ https)" value="${esc(q.img||'')}"><select id="type"><option value="4">4 خيارات</option><option value="2" ${tf?'selected':''}>صح / خطأ</option></select><p>اكتب الخيارات وحدد موضع الصحيحة:</p>${[0,1,2,3].map(i=>`<div class="row opt"><input type="radio" name="c" value="${i}" ${q.c===i?'checked':''}><input class="o grow" placeholder="الموضع ${i+1}" value="${esc(q.o[i]||'')}"></div>`).join('')}
  <div class="row">الوقت <select id="s">${[10,15,20,30,60].map(v=>`<option ${q.s===v?'selected':''}>${v}</option>`).join('')}</select> النقاط <input type="number" id="p" value="${q.p}"></div><label><input type="checkbox" id="d" ${q.d?'checked':''}> نقاط مضاعفة</label> <label><input type="checkbox" id="m" ${q.m?'checked':''}> خلط عشوائي</label> <label><input type="checkbox" id="poll" ${q.poll?'checked':''}> استطلاع رأي (بلا نقاط)</label><br><button id="save">احفظ السؤال</button></div>
  <div class="box">${qs.map((x,i)=>`<div class="row"><span class="grow">${i+1}. ${esc(x.t)}</span><button data-e="${i}">تعديل</button><button data-x="${i}">حذف</button></div>`).join('')||'لا توجد أسئلة بعد، أضف أول سؤال.'}
  <div class="row"><input id="bn" placeholder="اسم القائمة"><button id="bs">احفظ القائمة</button><select id="bl"><option value="">افتح قائمة محفوظة</option>${Object.keys(banks).map(k=>`<option>${esc(k)}</option>`).join('')}</select></div>
  <div class="row"><button id="ej">تصدير JSON</button><button id="ec">تصدير CSV</button><label>استيراد <input type="file" id="imp" accept=".json,.csv"></label></div></div><label><input type="checkbox" id="scr" ${screenMode?'checked':''}> الأسئلة على شاشتي فقط (اللاعب يرى الرموز)</label><br><button class="go" id="start">ابدأ الجولة</button>`;
}
function bindEditor(){
  const type=()=>{const tf=$('type').value==='2';app.querySelectorAll('.opt').forEach((r,i)=>{r.hidden=tf&&i>1;const inp=r.querySelector('.o');if(tf&&i<2&&!inp.value)inp.value=['صح','خطأ'][i]});if(tf&&+app.querySelector('[name=c]:checked').value>1)app.querySelector('[name=c]').checked=true};
  $('type').onchange=()=>{app.querySelectorAll('.o').forEach(x=>x.value='');type()};type();
  $('save').onclick=()=>{const o=[...app.querySelectorAll('.o')].slice(0,+$('type').value).map(x=>x.value.trim());if(!$('t').value.trim()||o.some(x=>!x))return alert('أكمل السؤال والخيارات');const q={t:$('t').value.trim(),o,c:+app.querySelector('[name=c]:checked').value,s:+$('s').value,p:+$('p').value,d:$('d').checked,m:$('m').checked,img:$('img').value.trim(),poll:$('poll').checked};edit<0?qs.push(q):qs[edit]=q;edit=-1;draft()};
  app.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{edit=+b.dataset.e;hostView();$('t').focus()});
  app.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{qs.splice(+b.dataset.x,1);edit=-1;draft()});
  $('bs').onclick=()=>{const n=$('bn').value.trim();if(n){put('banks',{...get('banks',{}),[n]:qs});hostView()}};
  $('bl').onchange=()=>{if($('bl').value){qs=get('banks',{})[$('bl').value];edit=-1;draft()}};
  $('ej').onclick=()=>download('questions.json',JSON.stringify(qs,null,2));
  $('ec').onclick=()=>download('questions.csv','\ufeffالسؤال,1,2,3,4,الصحيحة,الوقت,النقاط,مضاعفة,خلط,صورة,استطلاع\n'+qs.map(q=>[q.t,...[0,1,2,3].map(i=>q.o[i]||''),q.c+1,q.s,q.p,+!!q.d,+!!q.m,q.img||'',+!!q.poll].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n'));
  $('imp').onchange=async e=>{try{const f=e.target.files[0],x=(await f.text()).replace(/^\ufeff/,'');const add=f.name.endsWith('.json')?JSON.parse(x):csv(x).slice(1).filter(r=>r[0]).map(r=>({t:r[0],o:r.slice(1,5).filter(Boolean),c:r[5]-1,s:+r[6]||20,p:r[7]===''||r[7]==null?1000:+r[7],d:r[8]==='1',m:r[9]==='1',img:r[10]||'',poll:r[11]==='1'}));if(!add.every(q=>q.t&&Array.isArray(q.o)))throw 0;qs.push(...add);draft()}catch{alert('الملف غير صالح')}};
  $('scr').onchange=()=>screenMode=$('scr').checked;
  $('start').onclick=()=>io_.emit('start',{qs,screen:screenMode},r=>alert(r.error));
}
function csv(x){const rows=[[]];let v='',q=false;for(let i=0;i<x.length;i++){const c=x[i];if(q){if(c==='"'){if(x[i+1]==='"'){v+='"';i++}else q=false}else v+=c}else if(c==='"')q=true;else if(c===','){rows.at(-1).push(v);v=''}else if(c==='\n'){rows.at(-1).push(v.replace(/\r$/,''));v='';rows.push([])}else v+=c}rows.at(-1).push(v);return rows}
function download(n,t){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t]));a.download=n;a.click()}
// لا نعيد رسم الصفحة أثناء الكتابة عند انضمام لاعب
io_.on('lobby',l=>{L=l;if(mode!=='host')return;const keep=[...app.querySelectorAll('#t,#img,.o,[name=c],#type,#s,#p,#d,#m,#poll,#bn')].map(e=>[e.value,e.checked]);hostView();app.querySelectorAll('#t,#img,.o,[name=c],#type,#s,#p,#d,#m,#poll,#bn').forEach((e,i)=>{if(keep[i]){e.value=keep[i][0];e.checked=keep[i][1]}});if($('type'))app.querySelectorAll('.opt').forEach((r,i)=>r.hidden=$('type').value==='2'&&i>1)});
io_.on('host',h=>{const fin=h.phase==='final'&&H.phase!=='final';H=h;if(mode==='host'){hostView();if(fin)confetti()}});
io_.on('progress',(a,n)=>{if($('prog'))$('prog').textContent=a+' / '+n});

function boot(){
  if(mode==='play')return me?join(me):joinView();
  if(!hostRoom)return hostView();
  io_.emit('rehost',hostRoom,r=>{if(r.error){hostRoom=null;put('host',null)}hostView()});
}
io_.on('connect',boot);onhashchange=()=>location.reload();
// رابط دعوة لغرفة أخرى يلغي الجلسة القديمة
const inv=new URLSearchParams(location.search).get('room');if(me&&inv&&inv.toUpperCase()!==me.code){me=null;put('player',null)}
