'use strict';
const {sin,cos,PI,abs,pow,sqrt}=Math,TAU=PI*2;
function seedRand(seed){
 let x=seed|0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)|0;return (x>>>0)/4294967296}
}
const thumbs=new Map();
function artwork(t){
 if(t.cover){
  const shell=document.createElement('span'),img=new Image();
  shell.className='thumb artSlot';img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
  const fallback=artwork({...t,cover:''});
  shell.append(fallback,img);
  img.onload=()=>{fallback.remove();img.className='ready'};
  img.onerror=()=>img.remove();img.src=t.cover;return shell
 }
 const id=t.album&&!['YouTube','Без альбома','Openverse','YouTube Music'].includes(t.album)?(t.albumArtist||t.artist)+' / '+t.album:t.id, c=document.createElement('canvas');c.width=c.height=300;c.className='thumb';
 const g=c.getContext('2d');
 if(thumbs.has(id)){g.drawImage(thumbs.get(id),0,0);return c}
 let n=0;for(const x of id)n=Math.imul(n,31)+x.charCodeAt(0)|0;
 const r=seedRand(n),mode=Math.floor(r()*6);
 g.fillStyle=r()<.5?'#111':'#ddd';g.fillRect(0,0,300,300);
 g.translate(150,150);g.rotate(r()*2-.8);
 g.strokeStyle=g.fillStyle==='#111111'?'#eee':'#111';
 g.fillStyle=g.strokeStyle;
 const p=r()*8;
 for(let i=0;i<80;i++){
   let v=i/79;
   g.beginPath();
   if(mode===0){g.ellipse(sin(v*6)*42,cos(v*5)*20,22+125*v,18+72*v,v*3,0,TAU)}
   if(mode===1){const x=r()*400-200,y=r()*400-200;g.globalAlpha=.4*r();g.fillRect(x,y,100*r(),200*r());g.strokeRect(x,y,100*r(),200*r())}
   if(mode===2){g.moveTo(-210,220-v*450);g.quadraticCurveTo(180,120-90*v,sin(v*2+p)*250,-240)}
   if(mode===3){g.rotate(.017);g.rect(-130+80*v,-125+110*v,260-90*v,265-250*v)}
   if(mode===4){for(let j=-210;j<210;j+=3)g.lineTo(j,275*v-120+35*sin(p+j*.03+v*5)+r()*21)}
   if(mode===5){g.moveTo(-230,v*560-280);g.lineTo(0,16*sin(v*9+p));g.lineTo(240,v*310-155)}
   g.lineWidth=1+1.6*r();g.stroke()
 }
 const img=g.getImageData(0,0,300,300);
 for(let i=0;i<img.data.length;i+=4){const a=(r()-.5)*68;for(let j=0;j<3;j++)img.data[i+j]+=a}
 g.putImageData(img,0,0);
 if(thumbs.size>=180)thumbs.delete(thumbs.keys().next().value);
 const copy=document.createElement('canvas');copy.width=copy.height=300;copy.getContext('2d').drawImage(c,0,0);thumbs.set(id,copy);
 return c
}


// One audio clock drives the entire window.
const visual=(()=>{
 const rand=Math.random,noiseTable=Float32Array.from({length:9000},rand);
 let g,w,h,r,t=0,age=0,phase=0,beat=0,bass=0,mid=0,air=0,ink,bg,level,light,grain;
 let detail=1,now={i:[0,3,6,7][Math.floor(rand()*4)],p:rand()*TAU,k:3},next=null,bag=[],previous=0;
 const wav=new Float32Array(181),amp=new Float32Array(181);
 const names=['Ленты','Медуза','Звёздный дождь','Орбиты','Дифракция','Горизонт','Сплетение','Тоннель','Сетка'];
 function renew(){
  if(next){if(phase>.45)now=next;next=null}
  if(!bag.length)bag=names.map((_,i)=>i);
  if(bag.length===1&&bag[0]===now.i)bag.push((now.i+1)%names.length);
  const options=bag.filter(x=>x!==now.i);
  const i=options[Math.floor(rand()*options.length)];
  bag.splice(bag.indexOf(i),1);next={i,p:rand()*TAU,k:2+Math.floor(rand()*5)};
  phase=.001;age=0
 }
 const alpha=v=>g.globalAlpha=Math.min(1,level*Math.max(0,v));
 function line(a){alpha(a);g.stroke()}
 function dot(x,y,d){g.fillRect(x,y,d,d)}
 function ribbon(p,k){
  const n=Math.floor(80*detail),m=128;
  for(let j=0;j<=n;j++){
   const v=j/n,s=2*v-1,theta=t*.64+p+v*2.9;
   g.beginPath();
   for(let i=0;i<=m;i++){
    const u=i/m,x=u*2-1,fall=1-x*x;
    const a=sin(8*u+theta),b=cos(17*u-t*.53-s*2+p);
    const y=fall*(.47*a+.18*b+.25*s*cos(u*5+t*.43)+.13*amp[i]*cos(13*u+v*6)+.13*wav[i]);
    g.lineTo(w*(u*1.14-.07+.04*s*fall*b),h*(.5+.052*s+.48*y*(1+bass*.3)+x*.07*sin(t*.4)))
   }
   line(.21+.26*(1+sin(v*9+t))*.5+mid*.28)
  }
 }
 function medusa(p,k){
  const cx=w*(.5+.09*sin(.34*t+p)),cy=h*(.37+.034*cos(t*1.4)),R=r*(.195+.03*bass+.015*cos(t*2));
  g.save();g.translate(cx,cy);g.rotate(.15*sin(t*.7+p));
  const n=Math.floor(detail*104);
  for(let i=0;i<n;i++){
   const a=TAU*i/n+p+t*.23,b=cos(a),z=sin(a),radius=R*(.18+.8*noiseTable[i]);
   const len=h*(.32+.36*noiseTable[i+251]),f=10+z*4;
   g.beginPath();
   for(let j=0;j<=76;j++){
    const u=j/76,q=f*u-t*2+p;
    const x=radius*b*(1-u*.68)+u*R*(.45*sin(q+a)+.27*sin(2*q+z)+.7*cos(2*u+t*.66)+.2*wav[j])+.22*R*sin(q+z*1.7);
    g.lineTo(x,len*u+R*(.16*z+.12*cos(q+a)*u))
   }
   line(.11+.25*(z+1)/2+air*.27)
  }
  g.fillStyle=ink;
  const nCap=Math.floor(56*detail);
  for(let i=0;i<=nCap;i++){
    const v=i/nCap,a=1-v*v,rr=R*sqrt(a),z=-v*R*(.94+.14*sin(t*1.9));
    g.beginPath();
    for(let j=0;j<=88;j++){
      const b=j/88*TAU;
      g.lineTo(rr*cos(b),z+rr*(.21*sin(b)+.065*cos(k*b+p+t+v*3)+.025*amp[j]))
    }
    line(.44+v*.49);alpha(.025+v*.05);g.fill()
  }
  g.restore()
 }
 function stars(p){
  const x=w*(.5+.18*sin(t*.28+p)),y=h*(.5+.2*cos(t*.27));
  const n=Math.floor(980*detail);
  for(let i=0;i<n;i++){
    const j=i*4,a=noiseTable[j]*TAU+t*.036,z=(noiseTable[j+1]+t*(.074+.15*noiseTable[j+3]))%1;
    const R=(.028+z*z*.99)*r,dx=cos(a)*R*1.4,dy=sin(a)*R;
    const size=.6+z*z*noiseTable[j+2]*3,blur=.04+(.23+beat*.4)*noiseTable[j+2]**5;
    alpha(.28+.7*z);dot(x+dx,y+dy,size);
    if(noiseTable[j+2]>.7&&z>.22){
      const X=x+dx,Y=y+dy;
      for(let b=1;b<=3;b++){
       g.beginPath();g.moveTo(X,Y);g.lineTo(X-dx*blur*b/3,Y-dy*blur*b/3);
       g.lineWidth=size*(.35+b*.46);line((.28+air*.35)/b)
      }
      if(z>.52){alpha(.11);g.beginPath();g.arc(X,Y,size*2,0,TAU);g.fill()}
    }
  }
 }
 function orbits(p,k){
  g.save();g.translate(w*.5,h*.5);g.rotate(p+t*.19);
  const n=Math.floor(200*detail);
  for(let i=0;i<n;i++){
    const u=i/n,a=u*TAU,z=sin(a*2+p+t*.8);
    const x=r*.27*sin(a+t*.38),y=r*.15*cos(a*k+t*.26);
    g.beginPath();g.ellipse(x,y,r*(.11+.056*z+.02*amp[i%128]),r*(.15+.038*cos(a+p)+.055*bass),a+t*.21,0,TAU);line(.12+.15*mid);
  }g.restore()
 }
 function rays(p,k){
  const x=w*(.5+.22*sin(t*.42)),y=h*(.5+.23*cos(t*.35+p)),radius=r*(.08+.046*bass+.03*beat);
  const n=Math.floor(580*detail);
  for(let i=0;i<n;i++){
   const a=noiseTable[i]*TAU+t*.04,z=noiseTable[i+600],R=r*(.18+z*.87);
   const v=a+.95*sin(p+t*.36+k*a);
   g.beginPath();g.moveTo(x+radius*.82*cos(a),y+radius*.82*sin(a));
   g.quadraticCurveTo(x+R*.39*cos(v),y+R*.35*sin(v),x+R*cos(a),y+R*sin(a));
   line(.13+.19*z);
   if(i%3===0){alpha(.8);dot(x+R*cos(a),y+R*sin(a),1.6+beat*3)}
  }
  alpha(1);g.beginPath();g.arc(x,y,radius,0,TAU);g.fill()
 }
 function horizon(p){
  const n=Math.floor(60*detail);
  for(let j=0;j<=n;j++){
   const v=j/n;
   g.beginPath();
   for(let i=0;i<=145;i++){
    const u=i/145,d=u-.5+.18*sin(v*4+t*.6);
    const y=h*(.25+v*.69-(.1+.08*cos(26*u+t+v*6)+.09*sin(12*u+p-v*8+t*.9)+.25*amp[i]+.08*wav[i])/(1+16*d*d));
    g.lineTo(w*(u*1.16-.08),y)
   }
   line(.26+.5*v)
  }
 }
 function weave(p,k){
  const n=Math.floor(101*detail),s=r*(.36+.05*bass);
  for(let i=0;i<=n;i++){
   const u=i/n-.5,a=TAU*u+t*.35;
   g.beginPath();
   for(let j=0;j<=108;j++){
    const v=j/108*TAU,q=v*2+t*.38+.45*sin(a+p),f=1+.22*cos(k*v+a+t)+.1*amp[j];
    const x=f*sin(q),y=.78*cos(v*3+a*.45+p),z=.26*sin(v+a);
    g.lineTo(w*.5+s*(x+.31*cos(a)+z),h*.5+s*(y+.3*sin(a)+.21*x*sin(t*.4)))
   }
   line(.19+.22*air)
  }
 }
 function tunnel(p,k){
  const n=Math.floor(94*detail);
  for(let i=0;i<n;i++){
   const u=(i/n+t*.12)%1,s=r*(.035+1.32*u*u),x=w*(.5+.14*sin(u*4+t*.48)),y=h*(.5+.11*cos(u*5+t*.73+p));
   const a=t*.24+u*1.72+.1*amp[i];
   g.beginPath();
   for(let j=0;j<=k+2;j++){const v=a+TAU*j/(k+2);g.lineTo(x+s*cos(v),y+s*sin(v))}
   line(.13+.48*u)
  }
 }
 function grid(p){
  const n=Math.floor(51*detail),a=sin(t*.4)*.21;
  g.save();g.translate(w*.5,h*.5);g.rotate(a);
  for(let l=0;l<2;l++)for(let i=0;i<=n;i++){
   const u=i/n-.5;g.beginPath();
   for(let j=0;j<=88;j++){
    const v=j/88-.5,x=l?u:v,y=l?v:u;
    const dx=x-.17*sin(t*.6),dy=y-.2*cos(t*.6+p),d=dx*dx+dy*dy;
    const f=(.049+.03*bass)/(.036+d),z=sin(sqrt(d)*21-t*2)*f;
    g.lineTo(w*1.25*(x+dx*z*.42),h*1.45*(y+dy*z*.58+.03*amp[j]))
   }line(.4+.25*cos(u*6+t))
  }g.restore()
 }
 const scenes=[ribbon,medusa,stars,orbits,rays,horizon,weave,tunnel,grid];
 function scene(s,l){
  if(l<.005)return;
  level=l;g.lineWidth=Math.max(.68,w/1550);g.fillStyle=g.strokeStyle=ink;
  g.save();g.translate(w/2,h/2);const z=.94+.055*bass+.05*beat+.02*cos(age);
  g.scale(z,z);g.translate(-w/2,-h/2);scenes[s.i](s.p,s.k);g.restore()
 }
 // A strand keeps the same (row, column) address as the surface changes.
 // Two reusable buffers contain xyz positions before perspective projection.
 const rows=96,cols=80,stride=(cols+1)*3;
 const origin=new Float32Array(rows*stride),target=new Float32Array(rows*stride);
 let camera=null,rush=false,continuous=true,signal=false;
 function field(s,out){
  const p=s.p,k=s.k,time=t*.54+p;
  for(let j=0;j<rows;j++){
   const v=j/(rows-1),d=v-.5,a=v*TAU+p,b=sin(a),c=cos(a),freq=amp[j+14];
   const q=time+v*2.7,jitter=noiseTable[j],seed=noiseTable[j+173];
   const angle=a+.32*sin(time+a*2),azimuth=TAU*seed+time*.22;
   let off=j*stride;
   for(let i=0;i<=cols;i++){
    const u=i/cols,f=u-.5,l=u*TAU,energy=amp[i*2],sample=wav[i*2];
    let x,y,z;
    switch(s.i){
     case 0:{ // A twisting length of tape
       const m=1-3.1*f*f,e=l*1.35+q;
       x=1.96*f+.21*d*cos(e);
       y=m*(.24*sin(e)+.095*cos(2*l-q)+d*.27*cos(l+time)+.09*energy+.06*sample);
       z=.32*cos(l+time)+.33*d*sin(e);
       break
     }
     case 1:{ // A bell and the filaments trailing from its rim
       const head=Math.min(1,u/.39),tail=Math.max(0,(u-.39)/.61);
       const radius=(.23+.022*cos(3*time)+bass*.04)*sin(head*PI/2)*(1-.66*tail);
       const sway=tail*(.095*sin(tail*8-time*3+a)+.115*cos(tail*4-time)+.05*sample);
       x=radius*c+sway;
       y=-.38+.26*(1-cos(head*PI/2))+.024*sin(k*a+time)*head+tail*(.34+.3*jitter);
       z=radius*b+.06*tail*cos(tail*13+q);
       break
     }
     case 2:{ // Converging rays, with a bright point at the end of each filament
       const distance=.06+.995*seed*seed,rad=distance*(.9-u*(.12+beat*.31+.06*sin(a+time)));
       const ray=a+.34*jitter+.25*sin(time);
       x=rad*cos(ray)*1.32+.17*cos(time);y=rad*sin(ray)+.13*sin(time*.93);
       z=.35*sin(azimuth)+f*.34;
       break
     }
     case 3:{ // A toroidal knot
       const orbit=l+q*.16,root=.245+.095*cos(k*orbit+time+a)+.045*freq;
       x=root*cos(orbit*2)+.18*cos(angle);
       y=root*sin(orbit*2)+.13*sin(angle*2+time);
       z=.23*sin(k*orbit+time+a)+.17*b;
       break
     }
     case 4:{ // Twisted aperture
       const radius=.07+u*u*(.42+.3*jitter)+.028*bass;
       const ray=a+u*(1.55*sin(time)+.4*sin(k*a+time))+time*.21;
       x=radius*cos(ray)+.12*sin(time);
       y=radius*sin(ray)+.1*cos(time*.67);
       z=.35*cos(a+time+u*3)+.09*sample;
       break
     }
     case 5:{ // Parallel wave fronts
       const offset=f+.21*sin(q*1.3);
       x=f*1.96;
       y=.62*d-(.12*sin(l*2+q)+.095*cos(l*4-v*5+time)+.14*energy+.09*sample)/(1+24*offset*offset);
       z=.62*d;
       break
     }
     case 6:{ // Interlaced Lissajous curves
       const knot=l*2+time*.45+.45*sin(a+p),mag=.31+.054*cos(k*l+a+time)+.032*energy;
       x=mag*sin(knot)+.13*c;
       y=mag*cos(l*3+.68*a+time*.61)+.082*b;
       z=.33*sin(l+angle+time)+.14*cos(knot);
       break
     }
     case 7:{ // A helical, fluted tunnel
       const ray=l+v*2+time*.5,rad=(.04+.83*v*v)*(1+.065*cos((k+2)*l+time)+.05*freq);
       x=rad*cos(ray)+.15*sin(4*v+time);
       y=rad*sin(ray)+.12*cos(5*v+time*1.3);
       z=.62*d+.045*sin(ray*3+time);
       break
     }
     default:{ // Folded mesh
       const X=j%2?d:f,Y=j%2?f:d,D=sqrt(X*X+Y*Y);
       const fold=.15*sin(D*17-time*2)+.08*cos(4*X+time)+.08*energy;
       x=X*1.42+fold*sin(Y*6+time);y=Y*.87+fold*cos(X*7+time);z=fold*1.4;
     }
    }
    out[off++]=x;out[off++]=y;out[off++]=z;
   }
  }
 }
 function flow(m){
  field(now,origin);
  if(next)field(next,target);
  const scatter=(now.i===2?1-m:0)+(next?.i===2?m:0);
  const spin=.21*sin(.28*t)+.18*cos(.16*t),cx=cos(spin),sx=sin(spin);
  const theta=.46*sin(.35*t),ct=cos(theta),st=sin(theta);
  const size=r*(.91+.14*bass+.047*beat),bend=.09*sin(t*.71);
  level=1;g.fillStyle=g.strokeStyle=ink;
  g.lineWidth=Math.max(.68,w/1550);
  for(let j=0;j<rows;j++){
   let off=j*stride,depth=0,px,py;
   g.beginPath();
   for(let i=0;i<=cols;i++){
    const x=origin[off]*(1-m)+target[off]*m;off++;
    const y=origin[off]*(1-m)+target[off]*m;off++;
    const z=origin[off]*(1-m)+target[off]*m;off++;
    const X=x*ct-z*st,Y=y+bend*X+.024*wav[i*2];
    depth=z*ct+x*st;
    const k=size/(1.18-.53*depth);
    const u=w*.5+(X*cx-Y*sx)*k,v=h*.5+(X*sx+Y*cx)*k;
    if(!i){px=u;py=v}
    g.lineTo(u,v)
   }
   line((.33+.14*cos(j*.18+t)+.14*mid+.18*depth)*(1-.43*scatter));
   if(scatter>.05){
    alpha(scatter*.98);dot(px,py,1+noiseTable[j]*2.5+beat);
   }
  }
 }
 function effects(n,kind){
  if(n<=0||kind==='none')return;
  level=1;
  const mode=kind==='auto'?['tape','grain','lines','drop','echo'][Math.floor(t/3)%5]:kind;
  if(mode==='grain'||mode==='tape'){
   if(!grain){
    grain=document.createElement('canvas');grain.width=grain.height=320;const ctx=grain.getContext('2d'),im=ctx.createImageData(320,320);
    for(let i=0;i<im.data.length;i+=4){const v=rand()*255;im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255}
    ctx.putImageData(im,0,0)
   }
   alpha(.26*n);const offset=Math.floor(rand()*250);
   g.save();g.translate(-offset,-offset);g.fillStyle=g.createPattern(grain,'repeat');g.fillRect(0,0,w+offset,h+offset);g.restore()
  }
  if(mode==='lines'||mode==='tape'){
    g.fillStyle=bg;alpha(.6*n);g.beginPath();
    for(let y=0;y<h;y+=4)g.rect(0,y,w,1);g.fill();
    alpha(.2*n);g.fillStyle=ink;g.fillRect(0,h*((t*.28)%1),w,2)
  }
  if(mode==='echo'){
    alpha(n*(.3+beat*.23));g.drawImage(g.canvas,0,0,w,h,4+n*(6+12*sin(t*3)),0,w,h);
  }
  if(mode==='drop'||mode==='tape'){
    if(rand()<n*.53+beat*.38){
     for(let i=0;i<2+5*n;i++){
      const y=rand()*h,hh=1+rand()**3*h*.095;
      alpha(.84);g.drawImage(g.canvas,0,y,w,hh,(rand()-.5)*w*n*.27,y,w,hh)
     }
    }
    alpha(n*.5);g.fillStyle=ink;
    for(let j=0;j<20*n;j++)g.fillRect(rand()*w,rand()*h,rand()*w*.08,rand()*2)
  }
 }
 const vu=()=>document.querySelector('#vu').getContext('2d');
 function render(c,dt,bins,wave,noise,live,isLight,prefs={},background=false,full=false){
   if(!c.width||!c.height)return;
   w=c.width;h=c.height;r=Math.min(w,h);g=c.getContext('2d',{alpha:false});
   light=isLight;ink=light?'#080808':'#f6f6f6';bg=light?'#fff':'#050505';
   detail=Math.min(1,Math.max(.56,w/1350));
   function avg(l,u){let n=0;for(let i=l;i<u;i++)n+=bins[i];return n/((u-l)*255)}
   if(live){
     const x=avg(2,15),smooth=1-Math.exp(-dt*11);
     beat=Math.max(beat*Math.exp(-dt*5),Math.max(0,x-bass)*2.65);
     bass+=smooth*(x-bass);mid+=smooth*(avg(17,180)-mid);air+=smooth*(avg(210,850)-air);
     t+=dt*(.76+mid*.68+beat*.56);age+=dt;
     for(let j=0;j<181;j++){
       const bin=Math.floor(3*480**(j/160));
       amp[j]+=((bins[bin]||0)/255-amp[j])*smooth;wav[j]+=(wave[3*j]/128-1-wav[j])*smooth
     }
   }
   const duration=prefs.interval||9;
   signal=!prefs.flow||prefs.flow==='signal';
   continuous=prefs.flow!=='scenes';
   if(live&&!signal){
     if(continuous){
       if(!next)renew();
       phase+=dt*(rush?1.52:(.92+.19*mid+.32*beat)/duration)
     }else{
       if(!next&&age>=duration-1.4&&(beat>.07||age>=duration))renew();
       if(next)phase+=dt*.51
     }
     if(phase>=1){phase=0;now=next;next=null;rush=false}
   }
   // The focal point leaves room for the queue. Moving into fullscreen
   // recentres the same surface, without resetting its animation clock.
   const width=c.clientWidth||w;
   const shift=full||background||width<=865?0:Math.min(.18,Math.max(300,Math.min(495,width*.28))*.5/width+.02);
   if(camera===null||!live)camera=shift;
   else camera+=(shift-camera)*(1-Math.exp(-dt*6.2));
   // Keep the clock running even with the tab backdrop disabled.
   if(background&&prefs.backdrop===0){previous=now.i;return}
   g.globalAlpha=1;g.fillStyle=bg;g.fillRect(0,0,w,h);g.fillStyle=ink;g.globalAlpha=.21;
   g.beginPath();
   for(let j=0;j<1400;j+=2)g.rect(w*((noiseTable[j]+t*.006)%1),h*noiseTable[j+1],1,1);
   g.fill();
   const m=phase*phase*(3-2*phase);
   g.save();g.translate(w*(.5-camera),h*(.5-camera*.27));
   const zoom=1-camera*1.22;
   g.scale(zoom,zoom);g.translate(-w*.5,-h*.5);
   if(signal)SIGNAL.render(g,w,h,dt,live,light,prefs,bass,mid,air,beat,amp,background,{x:w*(.5-camera),y:h*(.5-camera*.27),zoom});
   else if(continuous)flow(m);
   else {scene(now,1-m);if(next)scene(next,m)}
   g.restore();
   if(!background)effects(noise,prefs.effect||'auto');
   g.globalAlpha=1;
   const v=vu();v.clearRect(0,0,270,44);v.fillStyle=ink;
   for(let j=0;j<32;j++)for(let l=0;l<2;l++){
     v.globalAlpha=live&&j<32*(l?mid*.77+air*.36:bass*.82+beat*.26)?.95:.2;
     v.fillRect(j*8,6+l*18,5,11)
   }
   previous=now.i
 }
 function skip(live){
   if(signal){SIGNAL.skip(live);return}
   if(continuous&&live){rush=true;return}
   renew();
   if(!live){now=next;next=null;phase=0;rush=false}
 }
 return {render,renew,skip,get index(){return previous},get count(){return scenes.length}}
})();

