'use strict';
const EQ=(()=>{
 const freq=[40,90,220,520,1200,3200,7500,15000];
 const presets=[[0,0,0,0,0,0,0,0],[5,3,-1,-1.5,0,1,1,0],[-3,-2,-1,1,2.5,3,-1,1],[0,0,-1,-1,1,1,2,4],[4,2,-1.5,-2,0,1,3,2]];
 const fresh=(n=0)=>({bands:freq.map((f,i)=>({f,g:presets[n][i],q:1,on:true,type:i===0?'lowshelf':i===7?'highshelf':'peaking'})),pre:-Math.max(...presets[n]),preset:n});
 let data,ctx,filters,pre,model,bank,idx=2,c,drag=false,curve,axis,rate;
 const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
 const gain=b=>!['highpass','lowpass'].includes(b.type);
 const Q=b=>!['lowshelf','highshelf'].includes(b.type);
 const label=f=>f<1000?f+' Hz':+(f/1000).toFixed(2)+' kHz';
 const db=v=>(v>0?'+':'')+(+v).toFixed(1)+' dB';
 function init(){
  data=state.rack||{banks:[fresh(),fresh()],index:0,off:false};
  if(!state.rack&&state.eq?.length===7){
   const b=data.banks[0];
   [60,160,400,1000,2500,6000,10000,14000].forEach((f,i)=>{b.bands[i].f=f;b.bands[i].g=i===6?0:state.eq[i===7?6:i]});
   b.pre=-Math.max(0,...state.eq);b.preset=5
  }
  bank=data.banks[data.index];c=$('#plot');
  group('banks',i=>{data.index=i;bank=data.banks[i];sync()});
  $('#resetEQ').onclick=()=>{bank=data.banks[data.index]=fresh();sync()};
  $('#preset').onchange=e=>{if(e.target.selectedIndex<5)bank=data.banks[data.index]=fresh(e.target.selectedIndex);sync()};
  $('#bypass').onclick=()=>{data.off=!data.off;sync()};
  $('#bandOn').onclick=()=>{bank.bands[idx].on=!bank.bands[idx].on;sync(true)};
  $('#pre').oninput=e=>{bank.pre=+e.target.value;sync(true)};
  $('#type').onchange=e=>{bank.bands[idx].type=e.target.value;sync(true)};
  for(const [id,k,min,max] of [['hz','f',20,20000],['db','g',-12,12],['q','q',.2,16]]){
   $('#'+id).onchange=e=>{bank.bands[idx][k]=clamp(Math.round(+e.target.value*(k==='f'?1:10))/(k==='f'?1:10),min,max);sync(true)}
  }
  freq.forEach((f,i)=>$('#bands').append(btn('',()=>{idx=i;sync()})));
  const pos=e=>{const r=c.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  function nearest(e){
   const [x,y]=pos(e);
   return bank.bands.map((b,i)=>({i,d:Math.hypot(X(b.f)-x,Y(gain(b)?b.g:0)-y)})).sort((a,b)=>a.d-b.d)[0]
  }
  c.onpointerdown=e=>{
    const hit=nearest(e);if(hit.d>28)return;
    idx=hit.i;drag=true;c.setPointerCapture(e.pointerId);sync()
  };
  c.onpointermove=e=>{
   if(!drag){c.style.cursor=nearest(e).d<19?'grab':'crosshair';return}
   const [x,y]=pos(e),b=bank.bands[idx];
   b.f=Math.round(clamp(20*1000**((x-46)/(c.clientWidth-70)),20,20000));
   if(gain(b))b.g=clamp(Math.round(240*(.5-(y-23)/(c.clientHeight-55)))/10,-12,12);
   sync(true)
  };
  c.onpointerup=c.onlostpointercapture=c.onpointercancel=()=>drag=false;
  c.ondblclick=e=>{const hit=nearest(e);if(hit.d>28)return;idx=hit.i;bank.bands[idx]=fresh().bands[idx];sync(true)};
  c.onwheel=e=>{
   const hit=nearest(e);if(hit.d>32)return;e.preventDefault();idx=hit.i;
   let b=bank.bands[idx];if(Q(b))b.q=clamp(Math.round(10*b.q-Math.sign(e.deltaY))*.1,.2,16);sync(true)
  };
  preview(48000);sync()
 }
 function preview(sr){
   rate=sr;const offline=new OfflineAudioContext(1,1,sr);
   model=freq.map(()=>offline.createBiquadFilter());
   axis=Float32Array.from({length:650},(_,i)=>Math.min(sr/2-1,20*1000**(i/649)))
 }
 function connect(audio,out){
  ctx=audio;preview(ctx.sampleRate);
  pre=ctx.createGain();let last=pre;
  filters=freq.map(()=>{const f=ctx.createBiquadFilter();last.connect(f);last=f;return f});
  last.connect(out);apply();return pre
 }
 function apply(){
   curve=new Float32Array(axis.length);
   const mag=new Float32Array(axis.length),phase=new Float32Array(axis.length);
   bank.bands.forEach((b,i)=>{
    const on=b.on&&!data.off;
    for(const f of [model[i],filters?.[i]]){
     if(!f)continue;
     f.type=on?b.type:'peaking';
     for(const [param,val] of [[f.frequency,Math.min(b.f,rate*.495)],[f.gain,on?b.g:0],[f.Q,gain(b)?b.q:20*Math.log10(b.q)]]){
       if(f===model[i])param.value=val;
       else param.setTargetAtTime(val,ctx.currentTime,.012)
     }
    }
    model[i].getFrequencyResponse(axis,mag,phase);
    for(let n=0;n<axis.length;n++)curve[n]+=20*Math.log10(Math.max(.00001,mag[n]))
   });
   if(pre)pre.gain.setTargetAtTime(10**((data.off?0:bank.pre)/20),ctx.currentTime,.015)
 }
 function sync(custom=false){
  if(custom)bank.preset=5;
  apply();state.rack=data;save();dirty=true;
  const b=bank.bands[idx];choose('banks',data.index);
  $('#bypass').textContent=data.off?L('Обход'):L('Включён');icon($('#bypass'),'power');$('#bypass').classList.toggle('active',!data.off);
  $('#preset').selectedIndex=bank.preset;
  $('#bandTag').textContent='B'+pad(idx+1);
  $('#type').value=b.type;$('#bandOn').textContent=b.on?L('Полоса вкл.'):L('Полоса выкл.');
  $('#hz').value=b.f;$('#db').value=b.g;$('#q').value=b.q.toFixed(1);
  $('#db').disabled=!gain(b);$('#q').disabled=!Q(b);
  $('#pre').value=bank.pre;range($('#pre'));$('.pre output').textContent=db(bank.pre);
  $$('#bands button').forEach((e,i)=>{
   const a=bank.bands[i];e.classList.toggle('active',idx===i);
   e.replaceChildren(node('small','','B'+pad(i+1)+(a.on?'':' / OFF')),node('b','',label(a.f)),node('span','',gain(a)?db(a.g):a.type==='lowpass'?'LPF':'HPF'))
  })
 }
 function X(f){return 46+Math.log10(f/20)/3*(c.clientWidth-70)}
 function Y(db){return 23+(.5-db/24)*(c.clientHeight-55)}
 function paint(audio,bins){
  const g=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
  const css=getComputedStyle(document.body),ink=css.color,dim=css.getPropertyValue('--dim'),paper=css.getPropertyValue('--deep');
  g.setTransform(c.width/w,0,0,c.height/h,0,0);g.clearRect(0,0,w,h);
  g.font='12px Consolas, monospace';g.textAlign='center';g.fillStyle=dim;
  const line=(x,y,u,v)=>{g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()};
  g.strokeStyle=css.getPropertyValue('--line');
  for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){
    const x=X(f);line(x,Y(12),x,Y(-12));g.fillText(f>=1000?f/1000+'k':f,x,h-11)
  }
  for(const v of [-12,-6,0,6,12]){
   g.strokeStyle=v?css.getPropertyValue('--line'):dim;
   line(46,Y(v),w-24,Y(v));g.fillText((v>0?'+':'')+v,21,Y(v)+4)
  }
  if(audio){
   g.beginPath();g.moveTo(46,Y(-12));
   for(let i=0;i<axis.length;i++){
    const f=axis[i],j=f*4096/rate,k=Math.floor(j),p=j-k;
    const power=(bins[k]||0)*(1-p)+(bins[k+1]||0)*p;
    g.lineTo(X(f),Y(-12+power/255*23))
   }
   g.lineTo(w-24,Y(-12));g.closePath();g.fillStyle=ink;g.globalAlpha=.17;g.fill();g.globalAlpha=.5;g.strokeStyle=ink;g.stroke();g.globalAlpha=1
  }
  g.lineWidth=2;g.strokeStyle=ink;g.beginPath();
  for(let i=0;i<curve.length;i++)g.lineTo(X(axis[i]),Y(clamp(curve[i],-12,12)));
  g.stroke();g.lineWidth=1.5;
  for(const [i,b] of bank.bands.entries()){
   const x=X(b.f),y=Y(gain(b)?b.g:0);
   g.beginPath();g.arc(x,y,idx===i?13:10,0,Math.PI*2);g.strokeStyle=b.on?ink:dim;g.fillStyle=idx===i?ink:paper;g.fill();g.stroke();
   g.fillStyle=idx===i?paper:b.on?ink:dim;g.fillText(i+1,x,y+4)
  }
 }
 return {init,connect,paint,initLabels:()=>sync()}
})();

