const $=s=>document.querySelector(s);
const S={bpm:100,beats:4,sub:1,sound:'wood',vol:80,pat:[3,1,1,1],seq:[],useSeq:false,loop:false,vib:false};
let SM=4,ctx,noise,playing=false,done=false,nextT=0,bi=0,si=0,mi=0,seqI=0,seqM=0,timer,endT,q=[],wl,frV;
try{Object.assign(S,JSON.parse(localStorage.getItem('metro-v1')||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem('metro-v1',JSON.stringify(S))}catch(e){}};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const tName=b=>b<60?'Largo':b<66?'Larghetto':b<76?'Adagio':b<108?'Andante':b<120?'Moderato':b<156?'Allegro':b<176?'Vivace':b<200?'Presto':'Prestissimo';

function setTab(t){
  document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===t));
  document.querySelectorAll('.p').forEach(p=>p.hidden=p.dataset.tab!==t);
  $('.panels').scrollTop=0;
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));

function detect(){
  const ua=navigator.userAgent,touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1,short=Math.min(screen.width,screen.height);
  let d='desktop';
  if(/iPad|Tablet/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)||(/Android/i.test(ua)&&!/Mobile/i.test(ua)))d='tablet';
  else if(/iPhone|iPod|Android.*Mobile|Mobi/i.test(ua))d='phone';
  else if(touch&&short<600)d='phone';
  else if(touch&&short>=600&&/Android|Linux arm/i.test(ua))d='tablet';
  document.body.dataset.device=d;
  $('#vibRow').hidden=!(d!=='desktop'&&navigator.vibrate);
}

function fixPat(){S.pat=Array.from({length:S.beats},(_,i)=>S.pat[i]??(i?1:3));if(bi>=S.beats)bi=0}
function renderBeats(){
  const c=$('#beats');c.innerHTML='';
  S.pat.forEach((l,i)=>{
    const b=document.createElement('button');b.className='b';b.dataset.i=i;
    b.setAttribute('aria-label','Temps '+(i+1)+' : '+['muet','faible','moyen','fort'][l]);
    b.innerHTML='<i style="height:'+[8,34,66,100][l]+'%"></i>';
    b.onclick=()=>{S.pat[i]=S.pat[i]===0?3:S.pat[i]-1;renderBeats();save()};
    c.append(b);
  });
}
function renderSeq(){
  const L=$('#seqList');L.innerHTML='';
  L.hidden=!S.seq.length;if(!S.seq.length)return;
  S.seq.forEach((s,i)=>{
    const li=document.createElement('li');if(playing&&S.useSeq&&i===seqI)li.className='cur';
    li.innerHTML='<span>'+s.m+' mesure'+(s.m>1?'s':'')+' à '+s.bpm+' bpm, '+s.beats+' temps</span>';
    const x=document.createElement('button');x.textContent='×';x.setAttribute('aria-label','Supprimer l’étape '+(i+1));
    x.onclick=()=>{S.seq.splice(i,1);renderSeq();save()};li.append(x);L.append(li);
  });
}
function ui(){
  $('#bpmBig').textContent=S.bpm;$('#bpm').value=S.bpm;$('#tempoName').textContent=tName(S.bpm);
  $('#nBeats').textContent=S.beats;$('#nSM').textContent=SM;
  $('#vol').value=S.vol;$('#useSeq').checked=S.useSeq;$('#loop').checked=S.loop;$('#vib').checked=S.vib;
  document.querySelectorAll('[data-sub]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.sub===S.sub));
  document.querySelectorAll('[data-snd]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.snd===S.sound));
  $('#play').textContent=playing?'Arrêter':'Démarrer';$('#play').setAttribute('aria-pressed',playing);$('#orb').setAttribute('aria-pressed',playing);
  save();
}
const setBpm=v=>{S.bpm=clamp(Math.round(v),20,300);ui()};
const setBeats=n=>{S.beats=clamp(n,1,16);fixPat();renderBeats();ui()};

const canSay='speechSynthesis' in window;
function say(n){
  if(!canSay)return;
  const sy=speechSynthesis;sy.cancel();
  const u=new SpeechSynthesisUtterance(String(n));
  u.lang='fr-FR';u.volume=S.vol/100;u.rate=clamp(S.bpm/90,1,2.4);
  const v=sy.getVoices().find(v=>v.lang&&v.lang.toLowerCase().startsWith('fr'));if(v)u.voice=v;
  sy.speak(u);
}

function initAudio(){
  if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)();
    noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}
  if(ctx.state==='suspended')ctx.resume();
}
function play(t,l,sub){
  if(l===0||S.sound==='voice')return;
  const v=(S.vol/100)*(sub?.3:[0,.4,.7,1][l]),k=sub?.85:[0,1,1.25,1.6][l];
  const g=ctx.createGain();g.connect(ctx.destination);
  const env=(vv,d)=>{g.gain.setValueAtTime(Math.max(vv,.001),t);g.gain.exponentialRampToValueAtTime(.0005,t+d)};
  const o=(type,f,d,f2)=>{const x=ctx.createOscillator();x.type=type;x.frequency.setValueAtTime(f,t);
    if(f2)x.frequency.exponentialRampToValueAtTime(f2,t+d);x.connect(g);x.start(t);x.stop(t+d+.03)};
  const nz=(type,f,d)=>{const s=ctx.createBufferSource(),fl=ctx.createBiquadFilter();s.buffer=noise;fl.type=type;fl.frequency.value=f;
    s.connect(fl);fl.connect(g);s.start(t,Math.random()*.5);s.stop(t+d+.02)};
  switch(S.sound){
    case'wood':env(v,.07);o('triangle',880*k,.07);o('sine',1760*k,.04);break;
    case'beep':env(v*.8,.09);o('sine',880*k,.09);break;
    case'click':env(v*.5,.02);o('square',1800*k,.02);break;
    case'cow':env(v*.35,.28);o('square',560*k,.28);o('square',845*k,.28);break;
    case'kick':env(v*1.2,.2);o('sine',150*k,.18,45);break;
    case'hat':env(v,.06);nz('highpass',6000*k,.06);break;
    case'snare':env(v,.16);nz('bandpass',1800*k,.15);o('triangle',200*k,.1,120);break;
    case'clap':g.gain.setValueAtTime(v,t);[.012,.024,.036].forEach((d,i)=>{g.gain.setValueAtTime(.05*v,t+d);g.gain.setValueAtTime(v,t+d+.008)});
      g.gain.exponentialRampToValueAtTime(.0005,t+.14);nz('bandpass',1300*k,.14);break;
    case'tom':env(v,.25);o('sine',220*k,.22,90);break;
    case'mar':env(v,.28);o('sine',523*k,.28);o('sine',2092*k,.05);break;
    case'clav':env(v*.9,.05);o('sine',2500*k,.05);break;
    case'drop':env(v*.8,.1);o('sine',1400*k,.1,500);break;
    case'syn':env(v*.3,.14);o('sawtooth',330*k,.14);break;
    case'tri':env(v*.4,.7);o('sine',3000*k,.7);o('sine',4500*k,.5);break;
  }
}

function sched(){
  while(!done&&nextT<ctx.currentTime+.12){
    const sub=si>0;
    play(nextT,sub?1:S.pat[bi],sub);
    q.push({t:nextT,b:bi,s:si,m:mi,st:seqI,sm:seqM,l:sub?1:S.pat[bi]});
    advance();
  }
}
function advance(){
  nextT+=60/S.bpm/S.sub;
  if(++si>=S.sub){si=0;if(++bi>=S.beats){bi=0;mi++;measureDone()}}
}
function applyStep(i){const s=S.seq[i];S.bpm=s.bpm;S.beats=s.beats;S.pat=[...s.pat];renderBeats();ui();renderSeq()}
function measureDone(){
  if(S.useSeq&&S.seq.length){
    if(++seqM>=S.seq[seqI].m){seqM=0;seqI++;
      if(seqI>=S.seq.length){if(S.loop){seqI=0;applyStep(0)}else return finish()}
      else applyStep(seqI)}
  }
}
function finish(){done=true;clearInterval(timer);endT=setTimeout(()=>stop(true),Math.max(0,(nextT-ctx.currentTime)*1000))}

function frame(){
  if(!playing)return;
  const now=ctx.currentTime+(S.sound==='voice'?.09:0);
  while(q.length&&q[0].t<=now)flash(q.shift());
  requestAnimationFrame(frame);
}
function flash(e){
  if(e.s>0)return;
  if(S.sound==='voice'&&e.l>0)say(e.b+1);
  document.querySelectorAll('.b').forEach(b=>b.classList.toggle('on',+b.dataset.i===e.b));
  
  if(S.vib&&!$('#vibRow').hidden&&navigator.vibrate&&e.l)navigator.vibrate(e.l===3?35:15);
  let t='Mesure '+(e.m+1);
  if(S.useSeq&&S.seq.length&&S.seq[e.st])t='Étape '+(e.st+1)+' sur '+S.seq.length+', mesure '+(e.sm+1)+' sur '+S.seq[e.st].m;
  $('#status').textContent=t;
  if(e.b===0)renderSeq();
}

async function start(){
  initAudio();playing=true;done=false;bi=si=mi=seqI=seqM=0;q=[];
  if(S.useSeq&&S.seq.length)applyStep(0);
  nextT=ctx.currentTime+.08;timer=setInterval(sched,25);sched();
  try{wl=await navigator.wakeLock?.request('screen')}catch(e){}
  ui();frame();
}
function stop(natural){
  playing=false;clearInterval(timer);clearTimeout(endT);q=[];bi=si=mi=0;
  if(canSay)speechSynthesis.cancel();
  try{wl?.release()}catch(e){}
  document.querySelectorAll('.b').forEach(b=>b.classList.remove('on'));
  $('#status').textContent=natural===true?'Terminé':'Prêt';renderSeq();ui();
}
const toggle=()=>playing?stop():start();

let taps=[];
function tap(){
  const n=performance.now();if(taps.length&&n-taps[taps.length-1]>2000)taps=[];
  taps.push(n);taps=taps.slice(-6);
  if(taps.length>1)setBpm(60000/((taps[taps.length-1]-taps[0])/(taps.length-1)));
}

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(b){const d=+b.dataset.d;
    ({bpm:()=>setBpm(S.bpm+d),beats:()=>setBeats(S.beats+d),sm:()=>{SM=clamp(SM+d,1,999);ui()}})[b.dataset.act]();return}
  const sb=e.target.closest('[data-sub]');if(sb){S.sub=+sb.dataset.sub;ui();return}
  const sn=e.target.closest('[data-snd]');
  if(sn){S.sound=sn.dataset.snd;ui();
    if(S.sound==='voice'){if(canSay)say(1);else $('#status').textContent='Synthèse vocale indisponible sur ce navigateur'}
    else{initAudio();play(ctx.currentTime+.02,3,false)}}
});
$('#orb').onclick=toggle;$('#play').onclick=toggle;$('#tap').onclick=tap;
$('#bpm').oninput=e=>setBpm(+e.target.value);
$('#vol').oninput=e=>{S.vol=+e.target.value;save()};
$('#useSeq').onchange=e=>{S.useSeq=e.target.checked;save()};
$('#loop').onchange=e=>{S.loop=e.target.checked;save()};
$('#vib').onchange=e=>{S.vib=e.target.checked;save()};
$('#addStep').onclick=()=>{S.seq.push({m:SM,bpm:S.bpm,beats:S.beats,pat:[...S.pat]});S.useSeq=true;renderSeq();ui()};
$('#clrSeq').onclick=()=>{S.seq=[];S.useSeq=false;renderSeq();ui()};
addEventListener('keydown',e=>{
  if(document.body.dataset.device!=='desktop')return;
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
  else if(e.key==='ArrowUp'&&e.target.type!=='range'){e.preventDefault();setBpm(S.bpm+(e.shiftKey?5:1))}
  else if(e.key==='ArrowDown'&&e.target.type!=='range'){e.preventDefault();setBpm(S.bpm-(e.shiftKey?5:1))}
  else if(e.key==='t'||e.key==='T')tap();
});
addEventListener('resize',detect);addEventListener('orientationchange',detect);
document.addEventListener('visibilitychange',async()=>{if(playing&&document.visibilityState==='visible'){try{wl=await navigator.wakeLock?.request('screen')}catch(e){}}});
if(canSay)speechSynthesis.getVoices();

S.bpm=clamp(S.bpm,20,300);S.beats=clamp(S.beats,1,16);fixPat();
detect();setTab('tempo');renderBeats();renderSeq();ui();
