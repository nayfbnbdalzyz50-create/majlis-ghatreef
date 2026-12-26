const express=require('express'),http=require('http'),crypto=require('crypto');
const app=express(),srv=http.createServer(app),io=require('socket.io')(srv,{maxHttpBufferSize:5e5});
app.get('/',(q,r)=>r.sendFile(__dirname+'/index.html'));
app.get('/app.js',(q,r)=>r.sendFile(__dirname+'/app.js'));
const rooms=new Map();
const code=()=>{let c;do c=String(crypto.randomInt(100000,1000000));while(rooms.has(c));return c};
const num=(v,min,max,d)=>Math.min(max,Math.max(min,Number(v)||d));
const clean=q=>{const o=(q.o||[]).slice(0,4).map(x=>String(x).slice(0,120));return{t:String(q.t||'').slice(0,300),o,c:num(q.c,0,o.length-1,0),s:num(q.s,5,120,20),p:Number.isFinite(+q.p)?Math.min(1e4,Math.max(0,+q.p)):1000,poll:!!q.poll,d:!!q.d,m:!!q.m,img:/^https:\/\//.test(q.img)?String(q.img).slice(0,500):''}};
const board=r=>[...r.players.values()].sort((a,b)=>b.score-a.score);
const lobby=r=>io.to(r.host).emit('lobby',{locked:r.locked,list:[...r.players].map(([id,p])=>({id,name:p.name,on:!!p.sid}))});
const progress=r=>io.to(r.host).emit('progress',[...r.players.values()].filter(p=>p.ans!=null).length,r.players.size);
const qData=r=>({n:r.i+1,of:r.qs.length,t:r.cur.t,o:r.cur.o,img:r.cur.img,d:r.cur.d,left:r.paused??Math.max(0,r.end-Date.now()),paused:r.paused!=null});
const rows=t=>t.slice(0,10).map(x=>[x.name,x.score,x.move||0]);
function teams(r){const t={};r.players.forEach(p=>{if(p.team){const x=t[p.team]||=[0,0];x[0]+=p.score;x[1]++}});return Object.entries(t).map(([n,[sum,k]])=>[n,Math.round(sum/k),0]).sort((a,b)=>b[1]-a[1])}
// يُرسل لكل لاعب وضعه الحالي (بدون الإجابة الصحيحة أثناء السؤال)
function sync(r,p){
  if(!p.sid)return;const top=board(r);
  const me={score:p.score,rank:top.indexOf(p)+1,pts:p.last,picked:p.ans,streak:p.streak||0,move:p.move||0};
  const s={phase:r.phase,me};
  if(r.phase==='question'||r.phase==='ready'){s.q=qData(r);if(r.screen)s.q={...s.q,t:'',img:'',o:s.q.o.map(()=>'')}}
  if(r.phase==='result'||r.phase==='final'){s.top=rows(top);s.teams=teams(r);s.poll=r.cur?.poll;if(r.show&&!s.poll&&r.phase==='result')s.correct=r.cur.o[r.cur.c]}
  io.to(p.sid).emit('state',s);
}
function hostSync(r){
  const s={phase:r.phase,i:r.i,total:r.qs.length,show:r.show};
  if(r.cur&&r.phase!=='lobby'){s.q=qData(r);s.correct=r.cur.c}
  if(r.phase==='result')s.dist=r.cur.o.map((_,i)=>[...r.players.values()].filter(p=>p.ans===i).length);
  s.top=rows(board(r));s.teams=teams(r);if(r.phase==='final')s.log=r.log;
  io.to(r.host).emit('host',s);
}
const all=r=>{r.players.forEach(p=>sync(r,p));hostSync(r)};
function finish(r){if(r.phase!=='question')return;clearTimeout(r.timer);r.paused=null;r.phase='result';r.show=true;const q=r.cur;if(!q.poll)r.players.forEach(p=>{if(p.ans!==q.c)p.streak=0});board(r).forEach((p,i)=>{p.move=p.was?p.was-i-1:0;p.was=i+1});r.log.push({t:q.t,a:[...r.players.values()].map(p=>[p.name,p.ans==null?'':q.o[p.ans],q.poll?'':p.ans===q.c?'صح':'خطأ',p.ans==null?'':p.sec])});all(r)}
function arm(r,ms){r.end=Date.now()+ms;r.paused=null;clearTimeout(r.timer);r.timer=setTimeout(()=>finish(r),ms)}
function next(r){
  clearTimeout(r.timer);
  if(r.i+1>=r.qs.length){r.phase='final';return all(r)}
  const q=r.qs[++r.i],order=q.o.map((_,i)=>i);
  if(q.m)for(let i=order.length-1;i>0;i--){const j=crypto.randomInt(i+1);[order[i],order[j]]=[order[j],order[i]]}
  r.cur={...q,o:order.map(i=>q.o[i]),c:order.indexOf(q.c)};
  r.players.forEach(p=>{p.ans=null;p.last=0});
  r.phase='ready';r.show=false;all(r);
  r.timer=setTimeout(()=>{r.phase='question';arm(r,q.s*1000);all(r);progress(r)},3000);
}
io.on('connection',s=>{
  let room,token;
  const on=(e,f)=>s.on(e,(d,cb)=>{try{f(d||{},typeof cb==='function'?cb:()=>{})}catch(err){console.error(err)}});
  const host=()=>{const r=rooms.get(room);return r&&r.host===s.id?r:null};
  on('create',(d,cb)=>{room=code();const key=crypto.randomUUID();rooms.set(room,{key,host:s.id,players:new Map(),banned:new Set(),phase:'lobby',i:-1,qs:[],locked:false,used:Date.now()});cb({code:room,key})});
  on('rehost',(d,cb)=>{const r=rooms.get(d.code);if(!r||r.key!==d.key)return cb({error:'انتهت الغرفة'});room=d.code;r.host=s.id;cb({ok:1});lobby(r);hostSync(r);progress(r)});
  on('join',(d,cb)=>{
    const r=rooms.get(String(d.code||'').toUpperCase()),name=String(d.name||'').trim().slice(0,20);
    if(!r)return cb({error:'رمز الدعوة غير صحيح'});
    let p=r.players.get(d.token);
    if(!p){
      if(!name)return cb({error:'اكتب اسمك'});
      if(r.locked)return cb({error:'الغرفة مغلقة حالياً'});
      if(r.banned.has(name))return cb({error:'تم حظر هذا الاسم'});
      if(board(r).some(x=>x.name===name))return cb({error:'الاسم مستخدم، اختر غيره'});
      if(r.players.size>=500)return cb({error:'الغرفة ممتلئة'});
      d.token=crypto.randomUUID();p={name,team:String(d.team||'').trim().slice(0,20),score:0,last:0,ans:null};r.players.set(d.token,p);
    }
    token=d.token;room=String(d.code).toUpperCase();p.sid=s.id;
    cb({token,name:p.name,code:room});lobby(r);sync(r,p);
  });
  on('answer',(d,cb)=>{
    const r=rooms.get(room),p=r&&r.players.get(token),i=d.i;
    if(!p||r.phase!=='question'||r.paused!=null||d.n!==r.i+1||p.ans!=null||Date.now()>r.end||!(i>=0&&i<r.cur.o.length))return;
    p.ans=i;const q=r.cur;
    p.sec=+(q.s-(r.end-Date.now())/1000).toFixed(1);if(!q.poll&&i===q.c){p.last=Math.round((q.p+q.p*.5*(r.end-Date.now())/(q.s*1000))*(q.d?2:1))+(q.p?Math.min(p.streak||0,5)*100:0);p.streak=(p.streak||0)+1;p.score+=p.last}
    cb({ok:1});progress(r);
    if([...r.players.values()].every(x=>x.ans!=null||!x.sid))finish(r);
  });
  on('start',(d,cb)=>{const r=host();if(!r)return;const qs=(d.qs||[]).slice(0,200).map(clean).filter(q=>q.t&&q.o.length>1);if(!qs.length)return cb({error:'أضف سؤالاً أولاً'});r.qs=qs;r.i=-1;r.screen=!!d.screen;r.log=[];r.players.forEach(p=>{p.score=0;p.streak=0;p.was=0;p.move=0});next(r)});
  on('cmd',d=>{
    const r=host();if(!r)return;r.used=Date.now();
    if(d.c==='next'&&r.phase==='result')next(r);
    if(d.c==='skip'&&r.phase==='question'){r.players.forEach(p=>{p.score-=p.last;if(p.ans===r.cur.c)p.streak--;p.last=0});next(r)}
    if(d.c==='pause'&&r.phase==='question'){if(r.paused==null){clearTimeout(r.timer);r.paused=Math.max(0,r.end-Date.now())}else arm(r,r.paused);all(r)}
    if(d.c==='show'){if(r.phase==='question')finish(r);else{r.show=!r.show;all(r)}}
    if(d.c==='end'&&r.phase!=='lobby'){clearTimeout(r.timer);r.phase='final';all(r)}
    if(d.c==='lock'){r.locked=!r.locked;lobby(r)}
    if(d.c==='kick'){const p=r.players.get(d.id);if(!p)return;if(d.ban)r.banned.add(p.name);io.to(p.sid).emit('kicked');r.players.delete(d.id);lobby(r)}
  });
  s.on('disconnect',()=>{const r=rooms.get(room),p=r&&r.players.get(token);if(p&&p.sid===s.id){p.sid=null;lobby(r)}});
});
setInterval(()=>rooms.forEach((r,c)=>{if(Date.now()-r.used>6*36e5)rooms.delete(c)}),6e5);
srv.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
