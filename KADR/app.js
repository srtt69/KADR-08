'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
// Retry a missed local stylesheet once if startup requests competed for a connection.
const skin=$('link[rel="stylesheet"]');
if(!skin.sheet)skin.replaceWith(skin.cloneNode());
if(window.kadrFrame&&window.chrome?.webview){
 document.body.classList.add('native');
 $('#caption').hidden=false;
 for(const b of $$('[data-window]'))b.onclick=()=>window.chrome.webview.postMessage(b.dataset.window)
}
const icons={
 maximize:'M4 4H20V20H4Z',
 gear:'M10 2H14L15 5L17 6L20 5L22 9L20 11V13L22 15L20 19L17 18L15 19L14 22H10L9 19L7 18L4 19L2 15L4 13V11L2 9L4 5L7 6L9 5ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12',
 cycle:'M3 9A9 9 0 0 1 19 6L21 8M21 3V8H16M21 15A9 9 0 0 1 5 18L3 16M3 21V16H8',
 play:'M6 4L20 12 6 20Z',pause:'M5 4H10V20H5ZM14 4H19V20H14Z',
 prev:'M5 4H8V20H5ZM19 4L8 12 19 20Z',next:'M16 4H19V20H16ZM5 4L16 12 5 20Z',
 heart:'M12 21L3.8 13C-3 5.2 7 0 12 7C17 0 27 5.2 20.2 13Z',
 more:'M3 11h2v2H3z M11 11h2v2h-2z M19 11h2v2h-2z',
 queue:'M3 5H21M3 11H15M3 17H12M18 14V21M14.5 17.5H21.5',
 theme:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 2V22A10 10 0 0 0 12 2',
 plus:'M4 12H20M12 4V20',minus:'M4 12H20',close:'M5 5L19 19M19 5L5 19',
 repeat:'M3 11V8Q3 5 6 5H20L16 1M21 13V16Q21 19 18 19H4L8 23',
 shuffle:'M2 5H5C11 5 13 19 18 19H22L18 15M2 19H5Q7 19 10 14M14 9Q16 5 18 5H22L18 1',
 sound:'M3 9H7L13 4V20L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
 silent:'M3 9H7L13 4V20L7 15H3ZM16 9L22 15M22 9L16 15',
 expand:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
 tune:'M2 7H7M11 7H22M2 17H13M17 17H22M7 4H11V10H7ZM13 14H17V20H13Z',
 search:'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',
 down:'M12 2V16M6 10L12 16L18 10M3 16V21H21V16',
 trash:'M3 6H21M9 6V3H15V6M5 6L6 21H18L19 6M10 10V17M14 10V17',
 edit:'M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10',
 reset:'M4 10A8.5 8.5 0 1 1 5 17M3 3V10H10',
 power:'M12 2V12M7 5A9 9 0 1 0 17 5',
 back:'M11 4L3 12L11 20M3 12H22',
 check:'M3 12L9 18L21 5',up:'M12 21V4M5 11L12 4L19 11',
 star:'M12 2L15 9L22 9L16.5 14L18 21L12 17L6 21L7.5 14L2 9L9 9Z'
};
function icon(el,name,on=false){
 const fill=on||['play','pause','prev','next','more','theme'].includes(name);
 el.querySelector('svg')?.remove();
 el.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill-rule="evenodd" stroke-linejoin="round" fill="'+(fill?'currentColor':'none')+'"><path d="'+icons[name]+'"/></svg>');
 if(el.title)el.setAttribute('aria-label',el.title)
}
$$('[data-icon]').forEach(el=>icon(el,el.dataset.icon));
function node(tag,cls='',txt=''){let e=document.createElement(tag);e.className=cls;e.textContent=txt;return e}
function btn(label,fn,ic,cls='',tip=''){
 let b=node('button',cls,label);b.type='button';b.onclick=fn;if(tip)b.title=tip;if(ic)icon(b,ic);return b
}
function fmt(v){v=Math.floor(v||0);return Math.floor(v/60)+':'+String(v%60).padStart(2,'0')}
function pad(n){return String(n).padStart(2,'0')}
function range(el){el.style.setProperty('--pct',(el.value-(+el.min||0))/((+el.max||100)-(+el.min||0))*100+'%')}
let timer;
function message(s,ms=4000){
 clearTimeout(timer);$('#alert').hidden=false;$('#alert').textContent=s;
 timer=setTimeout(()=>$('#alert').hidden=true,ms)
}
const state=JSON.parse($('meta[name=volna-usb]').content),token=$('meta[name=volna-token]').content;
const guest=$('meta[name=kadr-guest]').content==='1';
$('#guestBadge').hidden=$('#guestHint').hidden=!guest;
if(guest)document.title='KADR-08 / Guest';
const prefs=state.prefs??={};
setLanguage(prefs.lang||'ru');
const connection=new EventSource('/window/'+token);
connection.onerror=()=>message(L('Потеряна связь с плеером. Идёт переподключение.'));
async function api(path,data={},file=null,leaving=false,signal){
 const headers={'X-Volna':token};
 if(file)headers['X-Name']=encodeURIComponent(file.name);
 const body=file||JSON.stringify(data);
 const r=await fetch('/'+path,{method:'POST',headers,body,signal,keepalive:leaving&&body.length<20000});
 if(!r.ok&&r.status===403)throw Error(L('Перезапусти окно плеера.'));
 const result=await r.json();
 if(!r.ok)throw Error(L(result.error)||L('Ошибка сервера.'));
 return result
}
const locked=$('meta[name=kadr-locked]').content==='1';
let replacing=false;
let saving,persist=Promise.resolve();
function flush(leaving=false){
 clearTimeout(saving);saving=null;
 if(replacing||locked)return persist;
 const write=()=>api('settings',state,null,leaving).catch(()=>message(L('Не удалось сохранить настройки. Проверь доступ к папке.')));
 if(leaving)return write();
 return persist=persist.then(write)
}
function save(){clearTimeout(saving);saving=setTimeout(flush,250)}
const log=state.history??=[],likes=state.likes??=[],lists=state.lists??=[],saved=state.saved??={},stars=state.stars??=[],albums=state.albums??=[],recent=state.recent??=[];
let local=[],queue=[],page=0,shelf=0,detail=null,current=null,tail=null,active=false,transitioning=false,runId=0,pending=0;
let ctx,master,an,rack,dirty=true;
const bins=new Uint8Array(2048),wave=new Uint8Array(2048).fill(128);
function setup(){
 if(!ctx){
   ctx=new AudioContext();
   an=ctx.createAnalyser();an.fftSize=4096;an.smoothingTimeConstant=.72;
   master=ctx.createGain();const limiter=ctx.createDynamicsCompressor();
   limiter.threshold.value=-2;limiter.ratio.value=16;limiter.knee.value=2;
   rack=EQ.connect(ctx,an);
   an.connect(limiter).connect(master).connect(ctx.destination);volume()
 }
 return ctx.resume()
}
function volume(){if(ctx)master.gain.setTargetAtTime(+$('#vol').value/100,ctx.currentTime,.015)}
function lookup(id){return local.find(t=>t.id===id)||saved[id]}
function selected(){return current?.track||queue[0]||local[0]}
function cleanTitle(t){
 let name=t.title.replace(/\s*\(official (audio|video|music video)\)\s*$/i,'');
 const artist=t.artist.trim();
 if(name.toLowerCase().startsWith(artist.toLowerCase())){
   const suffix=name.slice(artist.length);
   if(/^\s+[-–—]\s+./.test(suffix))return suffix.replace(/^\s+[-–—]\s+/,'')
 }
 return name
}
function remember(t){
 if(t?.provider){
   saved[t.id]=t;
   if(Object.keys(saved).length>3400){
     const keep=new Set([t.id,...likes,...lists.flatMap(l=>l.ids),...albums.flatMap(l=>l.ids),...log.map(h=>h.id)]);
     for(const key in saved)if(!keep.has(key))delete saved[key]
   }
 }
 save()
}
function deck(track,url){
 const audio=new Audio(url),gain=ctx.createGain(),src=ctx.createMediaElementSource(audio);
 src.connect(gain).connect(rack);
 const d={audio,gain,src,track,entry:null};
 audio.onended=()=>{
   if(current!==d||!active||transitioning)return;
   if(failedFade){active=false;status();save()}else advance(1,0,true)
 };
 audio.onerror=()=>{if(current===d){active=false;transitioning=false;status();message(L('Поток прерван. Нажми воспроизведение для повтора.'))}};
 return d
}
function release(d){
 if(!d)return;
 d.audio.onended=d.audio.onerror=null;d.audio.pause();d.audio.removeAttribute('src');d.audio.load();d.src.disconnect();d.gain.disconnect()
}
function finishFade(){
 release(tail);tail=null;
 if(current){current.gain.gain.cancelScheduledValues(ctx.currentTime);current.gain.gain.value=1}
}
let lastSample=performance.now();
function account(){
 const now=performance.now(),elapsed=(now-lastSample)/1000;lastSample=now;
 if(!current||!active||current.audio.paused||current.audio.readyState<2||current.audio.seeking)return;
 if(!current.entry){
   const {id,title,artist,album}=current.track;
   remember(current.track);current.entry={event:crypto.randomUUID(),id,title,artist,album,at:Date.now(),seconds:0};log.unshift(current.entry);log.length=Math.min(3000,log.length)
 }
 const dt=Math.min(elapsed,2);current.entry.seconds+=dt;pending+=dt;
 if(pending>6){save();pending=0}
}
window.addEventListener('pagehide',()=>{account();flush(true);connection.close()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function request(t){return {provider:t.provider,id:t.key,title:t.title,album:t.album,artist:t.artist,num:t.num}}
function rotate(arr,t){const i=arr.findIndex(x=>x.id===t.id);return i<0?[t,...arr]:[...arr.slice(i),...arr.slice(0,i)]}
function randomize(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
let loading='',failedFade=false;
async function start(t,list=null,fade=0,auto=false,session=null){
 if(!t||t.missing)return;
 const id=++runId;
 transitioning=true;let next;
 loading=t.provider?L('Подключение · ')+cleanTitle(t):'';status();
 try{
   await setup();if(id!==runId)return;
   const url=t.provider?(await api('listen',request(t))).url:t.url;
   if(id!==runId)return;
   next=deck(t,url);next.gain.gain.value=0;
   await next.audio.play();
   if(id!==runId){release(next);return}
   account();finishFade();
   if(current&&fade>0&&!current.audio.ended&&!current.audio.paused&&Number.isFinite(current.audio.duration)&&Number.isFinite(next.audio.duration)){
     fade=Math.min(fade,Math.max(0,current.audio.duration-current.audio.currentTime),next.audio.duration*.45);
     tail=current;tail.gain.gain.setValueAtTime(1,ctx.currentTime);
     tail.gain.gain.linearRampToValueAtTime(0,ctx.currentTime+fade)
   }else{release(current);fade=0}
   next.gain.gain.setValueAtTime(0,ctx.currentTime);
   next.gain.gain.linearRampToValueAtTime(1,ctx.currentTime+fade);
   current=next;active=true;failedFade=false;
   queue=rotate(list||queue,t);
   if(list){endId=list.at(-1)?.id;mixSession=session}
   if(list&&state.shuffle){queue=[t,...randomize(queue.slice(1))];endId=queue.at(-1).id}
   state.last=t.id;remember(t);lastSample=performance.now();
   if(prefs.flow==='scenes')visual.renew();
   else if((!prefs.flow||prefs.flow==='signal')&&log.length&&SIGNAL.stats.position>.22)SIGNAL.skip(true);
   showTrack();tick();if(page===4)profile()
 }catch(e){
   if(next&&next!==current)release(next);
   if(id===runId){
     if(auto)failedFade=true;
     if(!current||current.audio.ended)active=false;
     message((e.name==='Error'&&e.message)||L('Не удалось воспроизвести. Выбери другую запись или источник.'),7000)
   }
 }finally{if(id===runId){transitioning=false;loading='';status()}}
}
function advance(dir,fade=0,auto=false){
 if(auto&&!state.loop&&mixSession&&current.track.id===endId&&queue.length>1){
   const pool=mixSession.mode===2?randomize(queue.slice(1)):rankedMix(mixSession.mode).filter(t=>t.id!==current.track.id);
   if(pool.length){
    if(mixMode===mixSession.mode){mix=pool;drawMix()}
    const order=[...pool,current.track];
    return start(order[0],order,fade,true,mixSession)
   }
 }
 if(auto&&state.loop===2)return start(current.track,null,fade,true);
 if(auto&&!state.loop&&queue.length<2){
   if(current.audio.ended){active=false;status();save()}return
 }
 const next=dir>0?(queue[1]||queue[0]):queue.at(-1);
 if(!next)return;
 if(auto&&!state.loop&&current.track.id===endId){if(current.audio.ended){active=false;status();save()}return}
 return start(next,null,fade,auto)
}
let endId='';
function playFrom(t,list){
 if(t?.missing){message(L('Добавь этот аудиофайл на устройство.'));return}
 return start(t,list.filter(item=>!item.missing),active ? .22 : 0)
}
async function toggle(){
 if(transitioning){++runId;loading='';transitioning=false;failedFade=true;status();return}
 if(!current||current.audio.error||current.audio.ended)return start(selected());
 if(active){
   ++runId;account();active=false;current.audio.pause();tail?.audio.pause();await ctx.suspend();save()
 }else{
   await setup();await current.audio.play();if(tail&&!tail.audio.ended)await tail.audio.play();active=true;lastSample=performance.now()
 }
 status()
}
function status(){
 $('#play').title=loading?L('Отменить подключение'):active?L('Пауза'):L('Воспроизвести');
 $('#play').disabled=!selected()&&!loading;
 icon($('#play'),loading?'close':active?'pause':'play');
 $('#mini').textContent=loading||(selected()?selected().artist+' — '+cleanTitle(selected()):L('Выбери запись'));
 $('#repeat').classList.toggle('active',!!state.loop);$('#repeat').classList.toggle('one',state.loop===2);
 $('#repeat').title=[L('Повтор выключен'),L('Повтор очереди'),L('Повтор трека')][state.loop||0];$('#repeat').setAttribute('aria-label',$('#repeat').title);
 $('#shuffle').classList.toggle('active',!!state.shuffle);
 dirty=true
}
function tick(){
 account();
 const a=current?.audio,t=a?.currentTime||0,d=Number.isFinite(a?.duration)?a.duration:selected()?.seconds||0;
 $('#clock').textContent=fmt(t)+' / '+fmt(d);
 const rangeEl=$('#position');rangeEl.max=d||1;rangeEl.value=t;rangeEl.disabled=!current;range(rangeEl);
 if(active&&tail&&(tail.audio.ended||tail.gain.gain.value<.001)){release(tail);tail=null}
 const fade=+$('#fade').value;
 if(active&&!transitioning&&!failedFade&&!tail&&queue.length>1&&d&&d-t<=Math.min(d*.45,fade)&&fade>0)advance(1,d-t,true)
}
setInterval(tick,160);
$('#play').onclick=()=>toggle().catch(()=>message(L('Попробуй открыть запись ещё раз.')));
$('#prev').onclick=()=>advance(-1,active ? .35 : 0);
$('#next').onclick=()=>advance(1,active ? .35 : 0);
$('#shuffle').onclick=()=>{state.shuffle=!state.shuffle;if(state.shuffle&&queue.length>1){queue=[queue[0],...randomize(queue.slice(1))];endId=queue.at(-1).id}save();showTrack();message(state.shuffle?L('Очередь перемешана'):L('Перемешивание выключено'))};
$('#repeat').onclick=()=>{state.loop=((state.loop||0)+1)%3;status();save();message($('#repeat').title)};
$('#position').oninput=e=>{if(current){++runId;transitioning=false;loading='';finishFade();current.audio.currentTime=+e.target.value;failedFade=false;status();tick()}};
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.closest('input,select,dialog')&&!document.querySelector('dialog[open]')){e.preventDefault();toggle()}});
let beforeMute=50;
$('#mute').onclick=()=>{const v=$('#vol');if(+v.value){beforeMute=v.value;v.value=0}else v.value=beforeMute;v.oninput()};
for(const name of ['vol','fade','noise']){
 const el=$('#'+name);el.value=state[name]??el.value;
 el.oninput=()=>{el.nextElementSibling.textContent=el.value+(name==='fade'?L(' с'):'%');state[name]=el.value;range(el);volume();dirty=true;if(name==='vol')icon($('#mute'),+el.value?'sound':'silent');save()};
 el.oninput()
}


function choose(id,n){
 $$('#'+id+' button').forEach((b,i)=>{b.classList.toggle('active',n===i);b.setAttribute('aria-pressed',String(n===i))})
}
function group(id,fn){$$('#'+id+' button').forEach((b,i)=>b.onclick=()=>{choose(id,i);fn(i);dirty=true})}
function go(i){
 if(i!==2)closeHints();page=i;choose('pages',i);
 document.body.classList.toggle('reading',i!==0);
 $('#motion').hidden=true;
 if(!document.fullscreenElement)placeExpand();
 $$('main>section').forEach((s,j)=>s.hidden=i!==j);
 if(i===0&&mixMode!==2&&mix.length&&!mixSession)remix();
 if(i===1)library();if(i===2)$('#term').focus();if(i===4)profile();dirty=true
}
group('pages',go);
function theme(){document.body.classList.toggle('light',state.monoTheme===0);dirty=true}
$('#theme').onclick=()=>{state.monoTheme=state.monoTheme===0?1:0;theme();mixGraphic();save()};theme();
let idleTimer;
function wake(){
 clearTimeout(idleTimer);$('#glass').classList.remove('idle');
 if(document.fullscreenElement&&prefs.hideControls!=='show'&&$('#motion').hidden&&!$('footer').matches(':hover'))idleTimer=setTimeout(()=>$('#glass').classList.add('idle'),2400)
}
const footer=$('footer'),glass=$('#glass'),stage=$('#stage'),tools=$('.scopeTools'),motion=$('#motion');
function placeExpand(){
 if(page===0||document.fullscreenElement)tools.append($('#expand'));
 else $('#theme').before($('#expand'))
}
document.addEventListener('fullscreenchange',()=>{
 const full=!!document.fullscreenElement;
 if(full)glass.append(tools,motion,footer);
 else {stage.append(tools,motion);$('.chassis').append(footer);motion.hidden=true}
 placeExpand();
 $('#expand').title=full?L('Выйти из полноэкранного режима'):L('На весь экран');
 $('#expand').setAttribute('aria-label',$('#expand').title);
 wake();dirty=true;resizeArt()
});
footer.addEventListener('pointerleave',wake);
footer.addEventListener('pointerenter',wake);
glass.addEventListener('pointerdown',wake);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')motion.hidden=true;
 if(document.fullscreenElement)wake()
});
glass.addEventListener('pointermove',wake);
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():glass.requestFullscreen();
for(const area of [stage,$('#art')]){
 area.ondblclick=e=>{if(e.target===area)$('#expand').click()};
 area.onclick=e=>{if(e.target===area){motion.hidden=true;wake()}}
}
$('#fx').onclick=()=>{motion.hidden=!motion.hidden;wake()};
$('#sceneNext').onclick=()=>{visual.skip(active);dirty=true;wake()};
$('#bottomLike').onclick=()=>{if(selected())like(selected())};
$('#settings').onclick=()=>$('#options').showModal();
$('#optionsClose').onclick=()=>$('#options').close();
for(const k of ['lang','effect','quality','step','hideControls','flow']){
 const el=$('#'+k);el.value=prefs[k]??(k==='step'?'2':el.value);
 el.onchange=()=>{
  prefs[k]=el.value;
  if(k==='quality'||k==='flow'){resizeArt();$('#drive').parentElement.hidden=$('#flow').value!=='signal'}
  if(k==='lang'){
    setLanguage(el.value);EQ.initLabels();showTrack();drawMix();
    for(const n of ['noise','fade','interval','vol'])$('#'+n).oninput();
    if(page===2){if(term.value.trim())search();else suggestion()}
  }
  if(k==='effect'&&+$('#noise').value===0&&el.value!=='none'){$('#noise').value=35;$('#noise').oninput()}
  dirty=true;save()
 }
}
const drive=$('#drive');
drive.parentElement.hidden=$('#flow').value!=='signal';
drive.value=prefs.drive??68;
drive.oninput=()=>{prefs.drive=+drive.value;range(drive);drive.nextElementSibling.textContent=drive.value+'%';dirty=true;save()};
drive.oninput();
const backdrop=$('#backdrop');
backdrop.value=prefs.backdrop??60;
backdrop.oninput=()=>{
 prefs.backdrop=+backdrop.value;range(backdrop);
 backdrop.nextElementSibling.textContent=backdrop.value+'%';
 document.body.style.setProperty('--backgroundMix',backdrop.value/100);
 dirty=true;save()
};
backdrop.oninput();
$('#interval').value=prefs.interval||9;
$('#interval').oninput=()=>{const el=$('#interval');prefs.interval=+el.value;range(el);el.nextElementSibling.textContent=el.value+L(' с');save()};
$('#interval').oninput();
let wheelSum=0;
document.addEventListener('wheel',e=>{
 if(e.ctrlKey||e.target.closest('dialog,#plot,#motion,input:not(#vol),select')||!e.deltaY)return;
 if(!e.target.closest('#glass,footer,.now,#home:not(:has(aside:hover))')||e.target.closest('aside'))return;
 e.preventDefault();wheelSum+=e.deltaY*(e.deltaMode?60:1);
 if(Math.abs(wheelSum)<28)return;
 const v=$('#vol');v.value=Math.min(100,Math.max(0,+v.value-Math.sign(wheelSum)*Number(prefs.step||2)));wheelSum=0;v.oninput();wake()
},{passive:false});

const dialog=$('#dialog');
function panel(title){
 const h=node('div','sectionHead');h.append(node('h3','',title),btn('',()=>dialog.close(),'close','',L('Закрыть')));
 dialog.replaceChildren(h);if(!dialog.open)dialog.showModal();return dialog
}
dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}};
function action(label,fn,ic,cls=''){dialog.append(btn(label,()=>{dialog.close();fn()},ic,cls))}
function confirmAction(title,text,label,fn){
 panel(title).append(node('p','',text));action(label,fn,'trash','solid');action(L('Отмена'),()=>{},'close')
}
function fields(title,items,fn){
 panel(title);let inputs=[];
 for(const [text,value] of items){
   const l=node('label','',text),inp=node('input');inp.value=value;inp.maxLength=180;inp.required=true;l.append(inp);dialog.append(l);inputs.push(inp)
 }
 const submit=()=>{
   const args=inputs.map(i=>i.value.trim());
   if(args.includes('')){inputs[args.indexOf('')].focus();return}
   dialog.close();fn(...args)
 };
 inputs.forEach(i=>i.onkeydown=e=>{if(e.key==='Enter')submit()});
 dialog.append(btn(L('Сохранить'),submit,'check','solid'));inputs[0].focus();inputs[0].select()
}
function toggleID(arr,id){const i=arr.indexOf(id);if(i<0)arr.unshift(id);else arr.splice(i,1);save()}
function like(t){
 remember(t);toggleID(likes,t.id);showTrack();
 for(const b of $$('[data-like]'))if(b.dataset.like===t.id)paintLike(b,t);
 if(page===4)profile()
}
function paintLike(b,t){const liked=likes.includes(t.id);b.title=liked?L('Убрать из любимых'):L('В любимые');b.setAttribute('aria-pressed',liked);icon(b,'heart',liked)}
function heart(t){const b=btn('',()=>like(t));b.dataset.like=t.id;paintLike(b,t);return b}
function more(t,context){return btn('',()=>menu(t,context),'more','',L('Действия с треком'))}
function newList(t){
 fields(L('Новый плейлист'),[[L('Название'),'']],name=>{
   if(t)remember(t);
   lists.unshift({id:crypto.randomUUID(),name,ids:t?[t.id]:[]});save();message(L('Создан плейлист «')+name+'»');
   if(page===1&&!t)openShelf(3,lists[0]);else if(page===1)library()
 })
}
$('#create').onclick=()=>newList();
function addList(t){
 panel(L('Добавить в плейлист'));action(L('Новый плейлист'),()=>newList(t),'plus');
 for(const p of lists){
  const has=p.ids.includes(t.id);
  action(p.name,()=>{remember(t);if(!has)p.ids.push(t.id);save();message(has?L('Уже в плейлисте'):L('Добавлено в «')+p.name+'»');if(page===1)library()},has?'check':'plus')
 }
}
function addNext(t){
 if(t.id===selected()?.id)return message(L('Трек уже выбран'));
 queue=queue.filter(x=>x.id!==t.id);
 if(!queue.length||queue[0].id===endId)endId=t.id;
 queue.splice(1,0,t);showTrack();message(L('Следующим · ')+cleanTitle(t))
}
function menu(t,context){
 panel(cleanTitle(t));
 action(L('Добавить в плейлист'),()=>addList(t),'plus');
 action(likes.includes(t.id)?L('Убрать из любимых'):L('В любимые'),()=>like(t),'heart');
 if(!t.missing&&t.id!==selected()?.id)action(L('Слушать следующим'),()=>addNext(t),'queue');
 if(context==='queue')action(L('Убрать из очереди'),()=>{queue=queue.filter(x=>x.id!==t.id);if(endId===t.id)endId=queue.at(-1)?.id;showTrack()},'minus');
 if(context?.ids){
   const i=context.ids.indexOf(t.id);
   for(const [n,label,ic] of [[-1,L('Выше'),'up'],[1,L('Ниже'),'down']]){
    if(context.ids[i+n])action(label,()=>{[context.ids[i],context.ids[i+n]]=[context.ids[i+n],context.ids[i]];save();library()},ic)
   }
   action(L('Убрать из плейлиста'),()=>{context.ids.splice(i,1);save();library()},'minus')
 }
 action(stars.includes(t.artist)?L('Убрать артиста из любимых'):L('Любимый артист · ')+t.artist,()=>{toggleID(stars,t.artist);if(page===4)profile()},'star');
 action(L('Все треки артиста'),()=>artistView(t.artist),'search');
 if(t.provider&&!guest)action(L('Скачать на устройство'),()=>download(t),'down');
 else if(!t.provider&&!t.missing){
  action(L('Изменить в фонотеке'),()=>fields(L('Сведения о треке'),[[L('Название'),t.title],[L('Исполнитель'),t.artist],[L('Альбом'),t.album]],async(title,artist,album)=>{
    try{await api('edit',{id:t.id,title,artist,album});await refresh();message(L('Сведения обновлены'))}catch(e){message(e.message)}
  }),'edit');
  action(L('Удалить с устройства'),()=>confirmAction(L('Удалить «')+cleanTitle(t)+'»?',L('Аудиофайл будет удалён из папки KADR-08 без возможности отмены. Трек исчезнет из плейлистов и любимых.'),L('Удалить файл'),()=>remove(t)),'trash','danger')
 }
}
async function remove(t){
 if(transitioning)return message(L('Дождись завершения перехода.'));
 if(tail?.track.id===t.id)finishFade();
 if(current?.track.id===t.id){account();finishFade();release(current);current=null;active=false;status()}
 try{
  await api('delete',{id:t.id,confirm:t.id});
  for(const a of [likes,...lists.map(l=>l.ids),...albums.map(l=>l.ids)]){const i=a.indexOf(t.id);if(i>=0)a.splice(i,1)}
  queue=queue.filter(x=>x.id!==t.id);if(endId===t.id)endId=queue.at(-1)?.id;
  save();await refresh();message(L('Файл удалён'))
 }catch(e){message(e.message);showTrack()}
}
function entry(t,i,list,context=null){
 const row=node('div','entry'),compact=context==='queue';
 if(current?.track.id===t.id)row.classList.add('playing');
 const b=btn('',()=>playFrom(t,list),null,'text');
 b.append(node('b','',cleanTitle(t)),node('span','',t.artist+(context==='search'&&t.detail?'  /  '+t.detail:'')));
 b.title=t.artist+' — '+t.title;
 if(t.missing){row.classList.add('notHere');b.lastChild.textContent+='  /  '+L('На другом устройстве')}
 row.append(node('span','index',pad(i+1)),artwork(t),b);
 if(!compact){
   if(!t.provider)row.append(btn(t.album,()=>openShelf(2,albumKey(t)),null,'album truncate'));
   row.append(node('span','tag',t.seconds?fmt(t.seconds):'—'));
   if(t.link?.startsWith('https://')){
    const a=node('a','','↗');a.href=t.link;a.target='_blank';a.rel='noopener noreferrer';a.title=L('Источник');row.append(a)
   }
   if(t.provider&&!guest)row.append(btn('',e=>download(t,e.currentTarget),'down','',L('Скачать на устройство')));
   row.append(heart(t))
 }
 row.append(more(t,context));
 row.oncontextmenu=e=>{e.preventDefault();menu(t,context)};
 return row
}
function showTrack(){
 const t=selected();status();
 $('#title').textContent=t?cleanTitle(t):L('Нет записей');
 $('#by').textContent=t?t.artist+'  /  '+t.album:L('Добавь музыку или открой поиск');
 $('#bottomLike').disabled=!t;
 if(t){paintLike($('#bottomLike'),t);$('#bottomLike').dataset.like=t.id;$('#fsCover').replaceChildren(artwork(t))}
 else $('#fsCover').replaceChildren();
 $('#cover').replaceChildren();$('#nowActions').replaceChildren();
 if(t){$('#cover').append(artwork(t));$('#nowActions').append(heart(t),more(t))}
 const q=$('#queue');q.replaceChildren();$('#count').textContent=pad(Math.max(0,queue.length-1));
 queue.slice(1).forEach((t,i)=>q.append(entry(t,i,null,'queue')));
 if(!q.childElementCount)empty(q,L('Здесь появятся следующие треки.'));
 if(page===1)library();if(page===4)profile()
}
$('#clear').onclick=()=>{mixSession=null;const pool=collection().filter(t=>!t.missing);queue=selected()?rotate(pool,selected()):pool;endId=queue.at(-1)?.id;showTrack();message(L('Очередь из фонотеки'))};
// A station lives only for this session. Ranking and recent-play penalties stay on this PC.
let mixMode=0,mix=[],mixId=0,mixBusy=false,mixError='',mixSeed='',mixSession=null;
function rankedMix(mode){
 const history=new Map(),artists=new Map(),liked=new Set(likes),starred=new Set(stars);
 for(const e of log){
  const h=history.get(e.id)||{time:0,last:0};
  h.last=Math.max(h.last,e.at);h.time+=e.seconds||0;history.set(e.id,h);
  artists.set(e.artist,(artists.get(e.artist)||0)+Math.min(180,e.seconds||0))
 }
 const pool=new Map(collection().map(t=>[t.id,t]));
 if(!mode)for(const e of log.slice(0,200)){const t=lookup(e.id);if(t)pool.set(t.id,t)}
 const selectedId=selected()?.id,now=Date.now();
 const scored=[];
 for(const t of pool.values()){
  if(t.missing)continue;
  const h=history.get(t.id)||{time:0,last:0};
  const days=(now-h.last)/86400000;
  let weight=1+(liked.has(t.id)?3:0)+(starred.has(t.artist)?2:0)+
      Math.min(1.6,(artists.get(t.artist)||0)/400)+Math.min(1,h.time/240);
  if(mode===1)weight=1+Math.min(24,days);
  else if(days<.6)weight*=.38;
  if(t.id===selectedId)weight*=.006;
  scored.push({t,key:-Math.log(1-Math.random())/weight})
 }
 scored.sort((a,b)=>a.key-b.key);
 const result=[];
 while(scored.length&&result.length<30){
  const first=scored.findIndex(x=>x.t.artist!==result.at(-1)?.artist && x.t.id!==selectedId);
  result.push(scored.splice(Math.max(0,first),1)[0].t)
 }
 return result
}
function mixGraphic(){
 const c=$('#mixWave'),g=c.getContext('2d');
 g.clearRect(0,0,c.width,c.height);g.strokeStyle=getComputedStyle(c).color;
 const random=seedRand(mix.reduce((v,t)=>Math.imul(v,31)+t.id.charCodeAt(0),mixMode+1));
 const phi=random()*6;
 for(let j=0;j<20;j++){
  g.beginPath();g.globalAlpha=.4+j*.022;
  for(let i=0;i<240;i+=2){
   const u=i/240;
   g.lineTo(i,50+Math.sin(Math.PI*u)*(28*Math.cos(8*u+phi+j*.12)+17*Math.sin(16*u-j*.15+phi)))
  }
  g.stroke()
 }
}
function drawMix(){
 choose('mixModes',mixMode);
 const lead=mixBusy?L('Поиск…'):mixError?L('Нет рекомендаций'):mixMode===2?mixSeed:
   mixMode===1?L('Давно не звучали'):L('По твоим вкусам');
 $('#mixTitle').textContent=lead;$('#mixTitle').title=lead;
 $('#mixDetail').textContent=mixError||(mixBusy?'YouTube Music':mix.length?
  (mixMode===2?'YouTube Music':L('Личная фонотека'))+'  /  '+pad(mix.length):L('Добавь музыку в фонотеку'));
 $('#mixDetail').title=$('#mixDetail').textContent;
 $('#mixPlay').disabled=!mix.length||mixBusy;
 const list=$('#mixList');list.replaceChildren();
 mix.forEach((t,i)=>{
  const row=node('div','entry');
  const label=btn('',()=>playMix(i),null,'text');
  label.append(node('b','',cleanTitle(t)),node('span','',t.artist));
  row.append(node('span','index',pad(i+1)),label,heart(t),more(t));
  list.append(row)
 });
 mixGraphic()
}
async function remix(mode=mixMode){
 const id=++mixId;mixMode=mode;mixError='';mixBusy=false;
 if(mode!==2){mix=rankedMix(mode);drawMix();return}
 const t=selected();mix=[];
 if(!t){mixError=L('Выбери запись');drawMix();return}
 mixSeed=cleanTitle(t);mixBusy=true;drawMix();
 try{
  const requestData=['ytmusic','youtube'].includes(t.provider)?{id:t.key}:{query:t.artist+' '+cleanTitle(t)};
  const rows=await api('radio',requestData);
  if(id!==mixId)return;
  mix=rows.map(r=>asTrack(r,'ytmusic','YouTube Music')).filter(r=>r.id!==t.id);
  if(!mix.length)mixError=L('Попробуй другой трек')
 }catch{if(id===mixId)mixError=L('Попробуй другой трек')}
 finally{if(id===mixId){mixBusy=false;drawMix()}}
}
function playMix(i){
 if(!mix[i])return;
 const tracks=[...mix.slice(i),...mix.slice(0,i)];
 return start(tracks[0],tracks,active?.32:0,false,{mode:mixMode})
}
group('mixModes',i=>remix(i));
$('#remix').onclick=()=>remix();
$('#mixPlay').onclick=()=>playMix(0);
function empty(el,text){const div=node('div','empty',text);el.append(div);return div}
const order=[1,2,3,0,4];
function openShelf(n,view=null){shelf=n;detail=view;choose('shelves',order.indexOf(n));$('#filter').value='';go(1);$('#shelf').scrollTop=0}
group('shelves',n=>openShelf(order[n]));
function artistView(artist){if(!collection().some(t=>t.artist===artist))return browseTop(artist,1);openShelf(0);$('#filter').value=artist;library()}
function albumKey(t){return JSON.stringify([t.albumArtist||t.artist,t.album])}
function crumb(el,title,back,rows){
 const bar=node('div','crumb'),lead=node('div','row grow');
 if(back)lead.append(btn('',back,'back','',L('Назад')));
 lead.append(node('h3','truncate',title));bar.append(lead);
 const available=rows?.filter(t=>!t.missing);
 if(available?.length)bar.append(btn(L('Включить'),()=>playFrom(available[0],available),'play','key'));
 el.append(bar);return bar
}
function renderRows(el,rows,context){
 rows.forEach((t,i)=>el.append(entry(t,i,rows,context)))
}
function tile(parent,item,title,sub,click){
 const b=btn('',click,null,'tile');b.append(artwork(item),node('b','',title),node('span','',sub));b.title=title+' — '+sub;parent.append(b)
}
function collection(){
 const linked=new Set([...likes,...lists.flatMap(l=>l.ids),...albums.flatMap(l=>l.ids)]);
 const present=new Set(local.map(t=>t.id));
 return [...local,...[...linked].map(id=>saved[id]).filter(t=>t&&!present.has(t.id))]
}
function library(){
 const target=$('#shelf'),q=$('#filter').value.trim().toLowerCase();
 target.replaceChildren();
 const fits=t=>[t.title,t.artist,t.album].join(' ').toLowerCase().includes(q);
 const all=collection();let rows,ctxList;
 if(!detail&&(shelf===2||shelf===3)){
   const grid=node('div','tiles');target.append(grid);
   if(shelf===2){
    const groups=new Map();
    for(const t of all){const k=albumKey(t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)}
    for(const [key,items] of groups)if(items.some(fits)){
     const a=items[0];tile(grid,a,a.album,(a.albumArtist||a.artist)+' · '+items.length,()=>openShelf(2,key))
    }
   }else for(const p of lists)if(p.name.toLowerCase().includes(q)){
     tile(grid,lookup(p.ids[0])||{id:p.id},p.name,L('Треков · ')+p.ids.length,()=>openShelf(3,p))
   }
   if(!grid.children.length)empty(target,q?L('Ничего не найдено.'):shelf===3?L('Нажми «+ Плейлист», чтобы создать первый список.'):L('В фонотеке пока нет альбомов.'));
   return
 }
 if(shelf===3){ctxList=detail;rows=detail.ids.map(lookup).filter(Boolean)}
 else if(shelf===2)rows=all.filter(t=>albumKey(t)===detail).sort((a,b)=>a.num-b.num);
 else rows=shelf===0?all:shelf===1?likes.map(lookup).filter(Boolean):local;
 rows=rows.filter(fits);
 const bar=crumb(target,shelf===3?detail.name:shelf===2?JSON.parse(detail).reverse().join('  /  '):L('Треков · ')+rows.length,detail?()=>openShelf(shelf):null,rows);
 if(shelf===2){
  const album=albums.find(l=>l.ids.some(id=>lookup(id)&&albumKey(lookup(id))===detail));
  if(album)bar.append(btn(L('Убрать из альбомов'),()=>confirmAction(L('Убрать альбом?'),L('Файлы, любимые треки и плейлисты останутся.'),L('Убрать'),()=>{albums.splice(albums.indexOf(album),1);save();openShelf(2)}),'minus','key'))
 }
 if(shelf===3){
  bar.append(btn('',()=>fields(L('Переименовать'),[[L('Название'),detail.name]],name=>{detail.name=name;save();library()}),'edit','',L('Переименовать')),
   btn('',()=>confirmAction(L('Удалить плейлист?'),L('Файлы останутся на устройстве.'),L('Удалить плейлист'),()=>{lists.splice(lists.indexOf(detail),1);save();openShelf(3)}),'trash','',L('Удалить плейлист')))
 }
 if(!rows.length)empty(target,q?L('Ничего не найдено.'):shelf===1?L('Нажми на сердечко рядом с треком.'):shelf===3?L('Открой меню трека «···» и выбери «Добавить в плейлист».'):L('Здесь пока нет треков.'));
 renderRows(target,rows,ctxList)
}
$('#filter').oninput=library;
async function refresh(){
 local=await api('catalog');
 const index=new Map(local.map(t=>[t.id,t]));
 if(current&&!current.track.provider)current.track=index.get(current.track.id)||current.track;
 queue=queue.map(t=>index.get(t.id)||t).filter(t=>t.provider||index.has(t.id));
 if(!queue.length){
   const last=lookup(state.last);
   const pool=collection().filter(t=>!t.missing);queue=last&&!last.missing?rotate(pool,last):pool;endId=queue.at(-1)?.id
 }
 if(mixMode!==2)remix();
 showTrack();tick()
}
async function upload(files){
 let n=0,errors=[];
 for(const f of files){
   message(L('Импорт · ')+f.name,60000);
   try{const r=await api('import',{},f);n+=r.added;if(r.failed)errors.push(L('Пропущено ')+r.failed)}
   catch(e){errors.push(e.message)}
 }
 await refresh();message(L('Добавлено · ')+n+(errors.length?' / '+errors[0]:''))
}
$('#add').onclick=()=>$('#files').click();
$('#files').onchange=e=>{upload([...e.target.files]);e.target.value=''};
window.ondragover=e=>e.preventDefault();window.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)upload([...e.dataTransfer.files])};


const matches=$('#matches'),term=$('#term'),provider=$('#provider');
let kind='songs',searchId=0,suggestId=0,hintTimer,cursor=-1;
$('#suggestionsEnabled').value=prefs.suggestions===false?'no':'yes';
$('#suggestionsEnabled').onchange=e=>{prefs.suggestions=e.target.value==='yes';save()};
const hintBox=$('#suggestions'),hintCache=new Map();
const indexed=s=>['apple','deezer','yandex','spotify'].includes(s);
const indexSource=()=>indexed(provider.value);
const labelOf=s=>[...provider.options].find(o=>o.value===s)?.textContent||s;
function trimRecent(){
 recent.splice(5);$('#eraseRecent').hidden=!recent.length;save()
}
if(recent.length>5)trimRecent();
$('#eraseRecent').hidden=!recent.length;
$('#eraseRecent').onclick=()=>{recent.length=0;trimRecent();closeHints();hintCache.clear();term.value='';++searchId;suggestion();term.focus()};
function closeHints(){
 clearTimeout(hintTimer);suggestId++;cursor=-1;hintBox.hidden=true;term.setAttribute('aria-expanded','false');term.removeAttribute('aria-activedescendant')
}
function hints(){
 closeHints();
 const q=term.value.trim().toLowerCase(),sid=suggestId,source=provider.value;
 if(q.startsWith('http')||prefs.suggestions===false)return;
 const localHints=q?[...recent,...local.flatMap(t=>[t.artist,cleanTitle(t),t.album])].filter(s=>s&&s.toLowerCase().includes(q)):recent;
 function fill(more){
  if(sid!==suggestId||page!==2||document.activeElement!==term)return;
  const items=[...new Set([...more,...localHints].filter(s=>s&&s.toLowerCase()!==q))].slice(0,5);
  cursor=-1;hintBox.replaceChildren();
  for(const [i,s] of items.entries()){
   const b=btn(s,()=>{term.value=s;search()},'search');
   b.id='hint'+i;b.tabIndex=-1;b.setAttribute('role','option');b.onmousedown=e=>e.preventDefault();
   const row=node('div','hintRow');row.append(b);
   if(recent.includes(s)){
    const remove=btn('',()=>{const n=recent.indexOf(s);if(n>=0)recent.splice(n,1);trimRecent();hints()},'close','',L('Удалить запрос'));
    remove.onmousedown=e=>e.preventDefault();remove.tabIndex=-1;row.append(remove)
   }
   hintBox.append(row)
  }
  hintBox.hidden=!items.length;term.setAttribute('aria-expanded',String(!!items.length))
 }
 if(q)fill([]);else if(recent.length)fill(recent);
 if(q.length<2||source==='openverse')return;
 const k=JSON.stringify([source,kind,q]);
 if(hintCache.has(k))return fill(hintCache.get(k));
 hintTimer=setTimeout(async()=>{
  try{
   const items=await api('suggest',{provider:source,query:q,kind});
   if(hintCache.size>=80)hintCache.delete(hintCache.keys().next().value);
   hintCache.set(k,items);fill(items)
  }catch{}
 },indexSource()?650:330)
}
term.oninput=hints;term.onfocus=hints;term.onblur=closeHints;
term.onkeydown=e=>{
 if(hintBox.hidden)return;
 const items=[...hintBox.querySelectorAll('[role=option]')];
 if(e.key==='Delete'&&cursor>=0&&items[cursor].nextElementSibling){e.preventDefault();items[cursor].nextElementSibling.click();return}
 if(e.key==='Escape'){e.preventDefault();closeHints()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();
  cursor=cursor<0?(e.key==='ArrowDown'?0:items.length-1):(cursor+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items.forEach((b,i)=>b.setAttribute('aria-selected',String(i===cursor)));
  term.setAttribute('aria-activedescendant',items[cursor].id);items[cursor].scrollIntoView({block:'nearest'})
 }
 if(e.key==='Enter'&&cursor>=0){e.preventDefault();items[cursor].click()}
};
function catalogHint(s=provider.value){
 if(s==='spotify')return L('Вставь ссылку Spotify на трек или альбом. Поиск по названию можно открыть в браузере ↗.');
 return s==='yandex'?L('Открой релиз в Яндекс Музыке ↗ или найди трек в YouTube Music.'):L('Каталог релизов. Для прослушивания выбери версию на YouTube.')
}
function suggestion(){
 matches.replaceChildren();
 const text=provider.value==='all'?L('Введи название или вставь ссылку. Сначала появятся ответы самых быстрых источников.'):indexSource()?catalogHint():provider.value==='archive'?L('Альбомы сообщества Netlabels с открытыми MP3.'):provider.value==='openverse'?L('Открытые записи и миксы. Лицензия указана у источника.'):provider.value==='youtube'?L('Подходит для официальных аудиозаписей и ссылок YouTube.'):L('Найди трек или альбом. Нажми на название, чтобы слушать без сохранения файла.');
 const e=empty(matches,text);e.append(node('br'));
 const examples=['openverse','archive'].includes(provider.value)?['techno','ambient','industrial']:kind==='albums'?['2hollis Pirouette','Travis Scott ASTROWORLD','Burial Untrue']:['2hollis crush','Kevin MacLeod Cipher','Boards of Canada'];
 for(const q of examples)e.append(btn(q,()=>{term.value=q;search()},null,'key'))
}
function configureSource(albumsMode=false){
 closeHints();searchId++;kind=albumsMode||provider.value==='archive'?'albums':'songs';choose('kinds',kind==='albums'?1:0);
 $('#kinds').hidden=!['all','ytmusic'].includes(provider.value)&&!indexSource();
 term.placeholder=['ytmusic','all'].includes(provider.value)||indexSource()?L('Исполнитель, трек или альбом'):provider.value==='youtube'?L('Исполнитель, трек или ссылка YouTube'):provider.value==='archive'?L('Альбом, артист или жанр'):L('Трек, автор или жанр')
}
provider.onchange=()=>{
 configureSource(kind==='albums'&&(['ytmusic','all'].includes(provider.value)||indexSource()));
 if(term.value.trim())search();else suggestion()
};
group('kinds',i=>{kind=i?'albums':'songs';if(term.value.trim())search();else suggestion()});
$('#finder').onsubmit=e=>{e.preventDefault();search()};
function asTrack(t,source,label){
 return {...t,key:t.id,id:source+':'+t.id,link:t.url,url:undefined,source:label,album:t.album||label,provider:source}
}
function saveAlbum(a,rows){
 const key=(a.provider||provider.value)+':'+a.id;
 if(!albums.some(l=>l.id===key))albums.unshift({id:key,name:a.title,ids:[...new Set(rows.map(t=>t.id))]});
 rows.forEach(remember);save();openShelf(2,albumKey(rows[0]))
}
function external(url,label){
 const a=node('a','',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a
}
function indexRow(t,i,source){
 const r=node('div','entry');
 const show=()=>{
  const results=[...matches.childNodes],position=matches.scrollTop;
  const previous=provider.value,q=term.value,wasAlbum=kind==='albums';
  provider.value=['yandex','spotify'].includes(source)?'ytmusic':'youtube';configureSource();
  term.value=(t.artist==='Spotify'?'':t.artist+' ')+t.title+(provider.value==='youtube'?' official audio':'');
  if(t.entity==='album'){kind='albums';choose('kinds',1)}
  search(null,()=>{
    provider.value=previous;configureSource(wasAlbum);term.value=q;matches.replaceChildren(...results);matches.scrollTop=position
  })
 };
 const b=btn('',show,null,'text');b.append(node('b','',t.title),node('span','',[t.artist,t.album].filter((v,i,a)=>v&&a.indexOf(v)===i).join('  /  ')));
 r.append(node('span','index',pad(i+1)),artwork(t),b,node('span','tag',t.seconds?fmt(t.seconds):'—'));
 if(t.url?.startsWith('https://')){
  const link=external(t.url,labelOf(source));link.className='origin';link.title=L('Источник');r.append(link)
 }
 r.append(btn(source==='yandex'?'YouTube Music':L('Найти аудио'),show,'search','key'));return r
}
function keyOf(t){
 const normal=s=>s.toLowerCase().normalize('NFKC').replace(/\s*[-–·]?\s*topic$/,'').replace(/[^\p{L}\p{N}]+/gu,'');
 return normal(t.artist)+'/'+normal(cleanTitle(t))
}
const songSources=['ytmusic','yandex','youtube','apple','deezer','spotify','openverse'];
const albumSources=['ytmusic','yandex','apple','deezer','spotify','archive'];
let cancelSearch;
async function search(album=null,returnTo=null){
 closeHints();const query=term.value.trim();if(!query)return;
 cancelSearch?.abort();
 const cancel=new AbortController();cancelSearch=cancel;
 const id=++searchId,from=provider.value;
 const direct=/^https?:\/\//i.test(query);
 const spotifyLink=/^https:\/\/open\.spotify\.com\//i.test(query);
 const youtubeLink=/^https:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\//i.test(query);
 const source=album?.provider||(spotifyLink?'spotify':youtubeLink?'youtube':from);
 const type=album?'album':direct?'songs':kind;
 const everything=source==='all';
 const sources=everything?(type==='albums'?albumSources:songSources):[source];
 const back=returnTo||(album?()=>search():null);
 matches.replaceChildren();matches.scrollTop=0;
 if(direct&&!spotifyLink&&!youtubeLink){empty(matches,L('Вставь ссылку YouTube или Spotify.'));return}
 if(!album&&!returnTo&&!direct){
  const i=recent.findIndex(s=>s.toLowerCase()===query.toLowerCase());if(i!==-1)recent.splice(i,1);
  recent.unshift(query);trimRecent()
 }
 const header=node('div'),line=node('div','sourceLine'),summary=node('span');
 const body=node('div',type==='albums'?'tiles':'');
 line.append(summary);
 if((source==='all'||source==='spotify')&&!direct&&!album)line.append(external('https://open.spotify.com/search/'+encodeURIComponent(query),'Spotify'));
 matches.append(header,line,body);
 const table=new Map(),errors=new Map();
 let pending=sources.length,hasScrolled=false;
 matches.onscroll=()=>{if(matches.scrollTop>10)hasScrolled=true};
 if(everything&&type==='songs'){
  const words=query.toLowerCase().split(/\s+/);
  const own=local.filter(t=>words.every(w=>[t.artist,t.title,t.album].join(' ').toLowerCase().includes(w))).slice(0,20);
  if(own.length)table.set('local',own)
 }
 const rendered=new Set(),playable=[];
 function sync(){
  if(id!==searchId)return;
  // Interleave sources. Never reorder a list once the listener starts browsing.
  const groups=[...table.values()],merged=new Map();
  for(let n=0;n<Math.max(0,...groups.map(g=>g.length));n++){
   for(const g of groups){
    const t=g[n];if(!t)continue;
    const k=everything?keyOf(t):t.id;
    const prev=merged.get(k);
    if(!prev||(prev.indexOnly&&!t.indexOnly)||prev.provider==='youtube'&&t.provider==='ytmusic')merged.set(k,t)
   }
  }
  const rows=[...merged.values()];
  if(!hasScrolled&&!body.matches(':focus-within,:hover')){
   body.replaceChildren();rendered.clear();playable.length=0
  }
  for(const t of rows){
   const key=everything?keyOf(t):t.id;
   if(rendered.has(key))continue;
   const i=rendered.size;rendered.add(key);
   if(type==='albums'){
    tile(body,t,t.title,t.artist+(t.detail?' · '+t.detail:''),()=>search(t));
    body.lastChild.append(node('span','origin',labelOf(t.provider)))
   }else if(t.indexOnly)body.append(indexRow(t,i,t.provider));
   else{
    playable.push(t);
    const el=entry(t,i,playable,'search');
    if(everything)el.querySelector('.text').after(node('span','origin',t.provider?labelOf(t.provider):L('На устройстве')));
    body.append(el)
   }
  }
  header.replaceChildren();
  const bar=crumb(header,album?album.artist+' / '+album.title:rows.length?L('Результаты · ')+rendered.size:pending?L('Поиск…'):L('Нет доступных записей. Измени запрос или источник.'),back,album?playable:null);
  if(album&&playable.length)bar.append(btn(L('В альбомы'),()=>saveAlbum(album,playable),'plus','key'));
  if(album?.url?.startsWith('https://'))bar.append(external(album.url,labelOf(source)));
  const slow=[...errors.keys()].filter(k=>k!=='spotify');
  summary.textContent=everything?[
    [...table.keys()].filter(k=>k!=='local').map(labelOf).join(' · '),
    pending?L('Поиск…')+' '+pending:'',
    slow.length?L('Недоступно · ')+slow.map(labelOf).join(', '):'',
    errors.has('spotify')?L('Spotify · в браузере'):''
  ].filter(Boolean).join('  /  '):errors.get(source)||(indexed(source)?catalogHint(source):'');
  line.hidden=!summary.textContent&&line.childElementCount===1
 }
 sync();
 async function load(s){
   try{
    const rows=await api('search',{provider:s,query:album?.id||query,kind:type},null,false,cancel.signal);
    if(id!==searchId)return;
    const data=rows.map(t=>type==='albums'||t.indexOnly?{...t,provider:s,album:t.album||album?.title||''}:asTrack(t,s,labelOf(s)));
    table.set(s,data)
   }catch(e){if(id===searchId)errors.set(s,e.message)}
   finally{pending--;sync()}
 }
 // Leave a connection for the player, media and preferences while servers reply.
 const remaining=[...sources];
 const worker=async()=>{while(id===searchId&&remaining.length)await load(remaining.shift())};
 await Promise.all(Array.from({length:Math.min(3,sources.length)},worker))
}
const downloading=new Set();
async function download(t,button){
 if(downloading.has(t.id))return message(L('Этот трек уже загружается'));
 downloading.add(t.id);if(button)button.disabled=true;
 message(L('Скачивание · ')+cleanTitle(t),120000);
 try{
  const r=await api('download',request(t));
  for(const a of [likes,...lists.map(l=>l.ids),...albums.map(l=>l.ids)]){
   const i=a.indexOf(t.id);if(i>=0){if(a.includes(r.track))a.splice(i,1);else a[i]=r.track}
  }
  for(const h of log)if(h.id===t.id)h.id=r.track;
  if(state.last===t.id)state.last=r.track;
  save();await refresh();
  const copy=lookup(r.track);
  if(copy){
   queue=queue.map(q=>q.id===t.id?copy:q).filter((q,i,a)=>a.findIndex(x=>x.id===q.id)===i);
   if(current?.track.id===t.id)current.track=copy;
   if(endId===t.id)endId=copy.id;
   showTrack()
  }
  if(button)icon(button,'check');
  message(r.added?L('Сохранено · ')+cleanTitle(t):L('Трек уже на устройстве'))
 }catch(e){message(e.message,8000)}
 finally{downloading.delete(t.id);if(button)button.disabled=false}
}
function spanTime(n){n=Math.floor(n);return n<60?n+L(' с'):n<3600?Math.floor(n/60)+L(' мин ')+n%60+L(' с'):Math.floor(n/3600)+L(' ч ')+Math.floor(n/60)%60+L(' мин')}
function browseTop(key,n,t){
 if(n===0)return replay(t);
 const found=collection().some(v=>n===1?v.artist===key:albumKey(v)===key);
 if(found)return n===1?artistView(key):openShelf(2,key);
 go(2);provider.value='all';term.value=n===1?key:t.artist+' '+t.album;
 $('#kinds').hidden=false;$('#kinds').children[n===1?0:1].click()
}
function profile(){drawProfile()}
function replay(t){const track=lookup(t.id);if(track)playFrom(track,[track,...collection().filter(x=>x.id!==track.id)]);else message(L('Файл недоступен.'))}
$('#rename').onclick=()=>fields(L('Профиль'),[[L('Имя'),state.name||'']],s=>{state.name=s;save();profile()});
$('#period').value=state.period||'0';$('#period').onchange=()=>{state.period=$('#period').value;save();profile()};
setInterval(()=>{if(page===4&&active&&!dialog.open&&!$('#stats').matches(':focus-within,:hover'))profile()},5000);
const canvas=$('#art');
for(const area of [stage,canvas]){
 area.addEventListener('pointerdown',ev=>{
  if(ev.target!==area||ev.button!==0||ev.detail>1||(prefs.flow&&prefs.flow!=='signal'))return;
  const r=canvas.getBoundingClientRect();
  SIGNAL.pulse((ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height)
 });
 area.addEventListener('pointermove',ev=>{
  if(ev.target!==area||$('dialog[open]'))return SIGNAL.pointAt(null);
  const r=canvas.getBoundingClientRect();
  SIGNAL.pointAt((ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height)
 });
 area.addEventListener('pointerleave',()=>SIGNAL.pointAt(null))
}
window.addEventListener('blur',()=>SIGNAL.pointAt(null));
let last=0,lastPlot=0,pixelLimit=1280,avgGap=17,samples=0;
function resizeArt(){
 if(!canvas.clientWidth)return;
 const max=prefs.quality==='eco'?880:prefs.quality==='fine'?1920:pixelLimit;
 const scale=Math.min(2,max/canvas.clientWidth,max*.72/canvas.clientHeight,devicePixelRatio);
 const w=Math.round(canvas.clientWidth*scale),h=Math.round(canvas.clientHeight*scale);
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 dirty=true
}
function draw(t){
 requestAnimationFrame(draw);
 if(document.hidden)return;
 const full=!!document.fullscreenElement,background=page!==0&&!full;
 const gap=t-last;
 const hover=(!prefs.flow||prefs.flow==='signal')&&SIGNAL.moving&&!background;
 if(!dirty&&((!active&&!hover)||gap<(background||prefs.quality==='eco'?30:12)))return;
 const dt=Math.min(.12,gap/1000);last=t;
 if(active){an.getByteFrequencyData(bins);an.getByteTimeDomainData(wave)}
 if(page===3&&!full&&(dirty||t-lastPlot>=28)){EQ.paint(ctx,bins);lastPlot=t}
 dirty=false;
 if(active&&!background&&gap>0&&gap<120&&(prefs.quality||'auto')==='auto'){
   avgGap+=.06*(gap-avgGap);
   if(++samples>90){
     const old=pixelLimit;samples=0;
     if(avgGap>22)pixelLimit=Math.max(820,pixelLimit-160);
     else if(avgGap<17.5)pixelLimit=Math.min(1440,pixelLimit+80);
     if(old!==pixelLimit)resizeArt()
   }
 }
 // The same world is projected behind every tab. Only the camera moves.
 visual.render(canvas,dt,bins,wave,+$('#noise').value/100,active,state.monoTheme===0,prefs,background,full)
}
const observer=new ResizeObserver(entries=>{
 for(const {target:c} of entries){
  if(!c.clientWidth)continue;
  if(c===canvas){resizeArt();continue}
  const scale=Math.min(2,1920/c.clientWidth,devicePixelRatio);
  c.width=Math.round(c.clientWidth*scale);c.height=Math.round(c.clientHeight*scale);dirty=true
 }
});
observer.observe(canvas);observer.observe($('#plot'));
if('mediaSession' in navigator){
 for(const [action,id] of [['previoustrack','prev'],['nexttrack','next'],['play','play'],['pause','play']]){
  try{navigator.mediaSession.setActionHandler(action,()=>{
    if((action==='play'&&active)||(action==='pause'&&!active)||$('dialog[open]'))return;
    $('#'+id).click()
  })}catch{}
 }
}
EQ.init();provider.onchange();choose('shelves',3);go(0);
refresh().catch(e=>message(e.message));
requestAnimationFrame(draw);

