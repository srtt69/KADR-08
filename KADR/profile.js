'use strict';
function drawProfile(){
 const root=$('#stats'),days=+$('#period').value,now=new Date(),start=new Date(now);
 const locale=prefs.lang==='en'?'en-US':'ru-RU';
 start.setHours(0,0,0,0);if(days>0)start.setDate(start.getDate()-days+1);
 const rows=log.filter(r=>!days||r.at>=+start);
 const first=new Date(rows.at(-1)?.at||now);
 const scope=days===1?'hour':days===365||(!days&&now-first>40*86400000)?'month':'day';
 let base=new Date(days?start:first);base.setHours(0,0,0,0);
 if(!days&&scope==='day'&&now-first<6*86400000){base=new Date(now);base.setHours(0,0,0,0);base.setDate(base.getDate()-6)}
 if(scope==='month')base.setDate(1);
 const points=[];
 if(scope==='hour'){
  for(let i=0;i<24;i++)points.push({label:pad(i)+':00',v:0,n:0})
 }else{
  while(base<=now&&points.length<600){
   const label=base.toLocaleDateString(locale,scope==='month'?{month:'short',year:'2-digit'}:{month:'short',day:'numeric'});
   points.push({label,v:0,n:0,at:+base});
   if(scope==='month')base.setMonth(base.getMonth()+1);else base.setDate(base.getDate()+1)
  }
 }
 if(!points.length)points.push({label:'—',v:0,n:0});
 for(const r of rows){
   const b=scope==='hour'?points[new Date(r.at).getHours()]:points.findLast(p=>p.at<=r.at);
   if(b){b.v+=r.seconds;b.n++}
 }
 const scroll=root.scrollTop;
 $('#profileName').textContent=state.name||L('Мой профиль');
 $('#monogram').textContent=(state.name||'K').trim().slice(0,1).toUpperCase();
 root.replaceChildren();
 const block=node('div','activity'),numbers=node('div','numbers');
 for(const [label,value] of [[L('Время прослушивания'),spanTime(rows.reduce((n,r)=>n+r.seconds,0))],[L('Запуски'),rows.length],[L('Любимые треки'),likes.length]]){
  const cell=node('div','',label);cell.append(node('b','',value));numbers.append(cell)
 }
 const graph=node('div','graph'),head=node('div','row'),hint=node('span','mono');
 head.append(node('h3','',L('Активность')),hint);
 const bars=node('div','bars'),axis=node('div','barLabels'),max=Math.max(.1,...points.map(p=>p.v));
 const top=points.reduce((best,p)=>p.v>best.v?p:best,points[0]);
 function hover(b){hint.textContent=b.label+'   /   '+spanTime(b.v)+'   /   '+b.n+' '+L('зап.')}
 hover(top);
 for(const [i,b] of points.entries()){
   const col=node('div','column'),fill=node('div','fill');
   col.tabIndex=0;
   col.title=b.label+' · '+spanTime(b.v);
   col.setAttribute('aria-label',col.title);col.onmouseenter=col.onfocus=()=>hover(b);
   col.onmouseleave=col.onblur=()=>hover(top);
   fill.style.height=b.v?Math.max(3,100*b.v/max)+'%':'2px';
   col.classList.toggle('zero',!b.v);col.append(fill);bars.append(col);
   const show=i%Math.ceil(points.length/(innerWidth<900?5:9))===0;
   const tick=node('span','',show?b.label:'');axis.append(tick)
 }
 graph.append(head,bars,axis);block.append(numbers,graph);root.append(block);
 const fav=node('div','starred');fav.append(node('b','',L('Любимые артисты')));
 for(const a of stars){
   const duo=node('div','duo');
   duo.append(btn(a,()=>artistView(a),'star'),btn('',()=>{toggleID(stars,a);profile()},'close','',L('Убрать артиста')));fav.append(duo)
 }
 if(!stars.length){
   const artists=[...new Set(rows.map(r=>r.artist))];
   if(artists.length)for(const a of artists.slice(0,4))fav.append(btn(a,()=>{toggleID(stars,a);profile()},'plus','key',L('Добавить в любимые артисты')));
   else fav.append(node('span','dim',L('Отметь артиста в меню трека.')))
 }
 root.append(fav);
 const switcher=node('div','row profileTabs');
 const tabs=node('div','tabs');
 tabs.append(btn(L('Рейтинг'),()=>{historyMode=false;profile()},null,historyMode?'':'active'),btn(L('История'),()=>{historyMode=true;profile()},null,historyMode?'active':''));
 switcher.append(tabs);
 if(!historyMode){
  const sorting=node('div','row sorting');
  for(const [i,label] of [L('По времени'),L('По запускам')].entries())sorting.append(btn(label,()=>{state.byPlays=!!i;save();profile()},null,'key'+(!!state.byPlays===!!i?' active':'')));
  switcher.append(sorting)
 }
 root.append(switcher);
 if(!historyMode){
  const tops=node('div','tops');root.append(tops);
  for(const [n,title] of [L('Топ треков'),L('Топ артистов'),L('Топ альбомов')].entries()){
   const col=node('div');col.append(node('h3','',title));tops.append(col);
   const map=new Map();
   for(const r of rows){
     const t=lookup(r.id)||r;
     if(n===2&&(!t.album||['YouTube','YouTube Music','Openverse','Без альбома'].includes(t.album)))continue;
     const key=[r.id,t.artist,albumKey(t)][n];
     const score=map.get(key)||{t,key,count:0,sec:0};score.count++;score.sec+=r.seconds;map.set(key,score)
   }
   const rank=[...map.values()].sort((a,b)=>state.byPlays?b.count-a.count||b.sec-a.sec:b.sec-a.sec||b.count-a.count);
   const value=s=>state.byPlays?s.count:s.sec;
   for(const [i,s] of rank.slice(0,6).entries()){
     let label=[cleanTitle(s.t),s.t.artist,s.t.album][n];
     const r=node('div','entry'),b=btn('',()=>browseTop(s.key,n,s.t),null,'text');
     b.append(node('b','',label),node('span','',spanTime(s.sec)+' · '+s.count+' '+L('зап.')));
     r.style.setProperty('--score',100*value(s)/Math.max(.01,value(rank[0]))+'%');
     r.append(node('span','index',pad(i+1)),artwork(s.t),b);
     if(n===1){const star=btn('',()=>{toggleID(stars,s.t.artist);profile()},null,'',L('Любимый артист'));icon(star,'star',stars.includes(s.t.artist));r.append(star)}
     col.append(r)
   }
   if(!map.size)empty(col,L('Пока нет данных'))
  }
 }else{
  let offset=0;
  const list=node('div');root.append(list);
  function moreLog(){
   for(const h of rows.slice(offset,offset+60)){
    const r=node('div','entry'),b=btn('',()=>replay(h),null,'text');b.append(node('b','',cleanTitle(h)),node('span','',h.artist));
    r.append(artwork(lookup(h.id)||h),b,node('span','mono dim',new Date(h.at).toLocaleString(locale,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})),node('span','tag',fmt(h.seconds)));list.append(r)
   }
   offset+=60;next.hidden=offset>=rows.length
  }
  const next=btn(L('Ещё'),moreLog,null,'key');root.append(next);moreLog();
  if(!rows.length)empty(list,L('Здесь появятся прослушанные записи.'))
 }
 root.scrollTop=scroll
}
let historyMode=false;

