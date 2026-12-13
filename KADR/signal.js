'use strict';
// A patch has a topology, a set of oscillators, and a way of laying ink.
// A shared material grid carries the simulation through every change of topology.
const SIGNAL=(()=>{
 const {sin,cos,sqrt,PI,random}=Math,T=2*PI;
 const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>x*x*(3-2*x);
 const range=(l,h)=>l+random()*(h-l),int=(l,h)=>Math.floor(range(l,h+1));
 const families=['sail','bloom','jet','knot','plates','plume','bell','fault','vortex','orbits','filigree','loom','prism','delta','nebula','cascade'];
 let deck=[],serial=0,clock=range(0,20),phase=0,rush=false,frame=0,carry=0,shock=0,kick=0,peak=0,cool=0;
 let cols,rows,count,heights,speed,xyz,edges,renderer,glFailed=false;
 const mouse={x:0,y:0,a:0,dx:0,dy:0,over:false,tx:0,ty:0};
 const pulses=[];
 function pulse(x,y){
  if(pulses.length===3)pulses.shift();
  pulses.push({x,y,age:0})
 }
 function pointAt(x,y){
  if(x==null){mouse.over=false;return}
  if(!mouse.over&&mouse.a<.02){mouse.x=x;mouse.y=y}
  mouse.tx=x;mouse.ty=y;mouse.over=true
 }
 function trackMouse(dt){
  const m=mouse,k=1-Math.exp(-dt*11),dx=m.tx-m.x,dy=m.ty-m.y;
  m.a+=(Number(m.over)-m.a)*k;
  m.dx+=(dx-m.dx)*k;m.dy+=(dy-m.dy)*k;
  m.x+=dx*k;m.y+=dy*k
 }
 function patch(last){
  if(!deck.length){
   deck=families.map((_,i)=>i);
   for(let i=deck.length-1;i>0;i--){const j=int(0,i);[deck[i],deck[j]]=[deck[j],deck[i]]}
   if(!serial){const hero=[0,1,3,5,9,10,14][int(0,6)],i=deck.indexOf(hero);[deck[i],deck[deck.length-1]]=[deck.at(-1),deck[i]]}
   else if(deck.at(-1)===last)deck.reverse()
  }
  const id=deck.pop(),seed=crypto.getRandomValues(new Uint32Array(1))[0],rand=seedRand(seed);
  return {id,serial:++serial,seed,n:Float32Array.from({length:768},rand),phase:range(0,T),rate:range(.53,1.3),
   sign:random()<.5?1:-1,k:int(2,7),l:int(2,5),stretch:range(.87,1.2),curl:range(.14,.78),
   fold:range(.12,.48),tilt:range(-.46,.46),skew:range(-.26,.26),style:int(0,3),turb:range(.025,.135)}
 }
 let a,b;
 function initialize(){if(!a){a=patch();b=patch(a.id)}}
 function advance(){a=b;b=patch(a.id);phase=0;rush=false}
 function skip(live){initialize();if(live)rush=true;else advance()}
 function reset(lite){
  cols=lite?72:128;rows=lite?24:68;count=cols*rows;
  heights=new Float32Array(count);speed=new Float32Array(count);xyz=new Float32Array(count*4);
  const links=[];
  for(let k=0;k<count;k++)if((k+1)%cols)links.push(k,k+1);
  edges=new Uint16Array(links);renderer?.indices(edges)
 }
 function initGL(){
  const layer=document.createElement('canvas');
  const gl=layer.getContext('webgl2',{alpha:true,antialias:true,depth:false,preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL2 unavailable');
  layer.addEventListener('webglcontextlost',()=>{renderer=null;glFailed=true});
  const program=gl.createProgram();
  function shader(type,src){
   const shader=gl.createShader(type);
   gl.shaderSource(shader,src);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
   gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  shader(gl.VERTEX_SHADER,`#version 300 es
   layout(location=0) in vec4 p;
   uniform vec2 scale;
   uniform float dust;
   out float opacity;
   void main(){
    gl_Position=vec4(p.xy*scale,0.,1.);
    float k=fract(float(gl_VertexID)*.618034);
    gl_PointSize=1.+(1.+p.z*.35)*k*k*k*(.75+2.6*dust);
    opacity=p.w;
   }`);
  shader(gl.FRAGMENT_SHADER,`#version 300 es
   precision mediump float;
   in float opacity;
   uniform float ink, points;
   out vec4 color;
   void main(){
    float a=opacity;
    if(points>0.)a*=points*smoothstep(0.,.48,.5-length(gl_PointCoord-.5)) * 2.;
    a=clamp(a,0.,.92);
    color=vec4(vec3(ink*a),a);
   }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('WebGL link');
  gl.useProgram(program);
  const uniform=name=>gl.getUniformLocation(program,name);
  const scale=uniform('scale'),ink=uniform('ink'),points=uniform('points'),dust=uniform('dust');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  function indices(values){gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,values,gl.STATIC_DRAW)}
  indices(edges);
  return {indices,draw(g,w,h,r,light,dots){
   if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h;gl.viewport(0,0,w,h)}
   gl.clear(gl.COLOR_BUFFER_BIT);
   gl.uniform2f(scale,2*r/w,2*r/h);gl.uniform1f(ink,light?.015:.99);
   gl.bufferData(gl.ARRAY_BUFFER,xyz,gl.DYNAMIC_DRAW);
   gl.uniform1f(points,0);gl.uniform1f(dust,dots);
   gl.drawElements(gl.LINES,edges.length,gl.UNSIGNED_SHORT,0);
   gl.uniform1f(points,.11+1.6*dots);
   gl.drawArrays(gl.POINTS,0,count);
   g.drawImage(layer,0,0)
  }}
 }
 function simulate(bass,mid,air,amp){
  // Symplectic Euler, a 90 Hz clock independent of the display refresh rate.
  for(let j=0;j<rows;j++){
   const v=j/(rows-1),base=j*cols,lower=j?base-cols:base,upper=j<rows-1?base+cols:base;
   const drive=(amp[Math.floor(v*157)]||0)*(.8+mid)*7;
   for(let i=0;i<cols;i++){
    const k=base+i,h=heights[k],u=T*i/cols;
    const lap=heights[base+(i+1)%cols]+heights[base+(i+cols-1)%cols]+heights[lower+i]+heights[upper+i]-4*h;
    const pressure=drive*sin(u*3-clock*4+v*5)+bass*5*sin(2*u+clock*3)+
       air*4*cos(u*13+v*17-clock*7)+kick*34*cos(u-shock)*sin(v*PI);
    speed[k]+=(lap*680-72*h-6.8*speed[k]+pressure)/90
   }
  }
  for(let k=0;k<count;k++)heights[k]+=speed[k]/90
 }
 const left=new Float32Array(4),right=new Float32Array(4);
 // u is arc length along a strand, v picks the strand. Open curves can
 // become closed ones without long artificial lines across the endpoints.
 function form(out,p,u,v,j,d,e,air){
  const t=clock*p.rate+p.phase,f=2*u-1,r=2*v-1,l=u*T,h=v*T,k=p.k,b=p.l;
  const n=p.n[j],z0=p.n[j+90],s=p.sign,phi=l+t*.19*s,q=t*.61+h;
  let x,y,z,ink=.86;
  switch(p.id){
   case 0:{ // tensioned sheets
    const a=phi*b*.5+q*.45,o=.42*r*cos(a)+d;
    x=1.94*f+.3*r*cos(l+t*.5);
    y=(.51*sin(l+t)+.28*sin(a*1.6)+o+.18*e)*(.98-.55*f*f);
    z=.63*r*sin(a)+.32*sin(phi*2);break
   }
   case 1:{ // diffraction rosette
    const a=phi+.28*r*sin(phi*k+t*.37),w=cos(k*phi+t*.45+v*2);
    const R=.74+.25*r+.26*w+.1*cos(2*phi+q)+d+.08*e;
    x=R*cos(a);y=R*sin(a);z=.52*sin(phi*k+q)+.21*cos(h+phi);break
   }
   case 2:{ // bent jets in a magnetic field
    const a=h+.2*n+sin(t*.46+k*h)*.48+s*u*(.53+p.curl);
    const R=.11+u*u*(.6+n*1.9)+d*.5;
    x=R*cos(a);y=R*sin(a);z=(z0-.5)*1.6+u*.36+sin(t+h)*.27;
    ink=(.32+n*.5+e)*(.45+u*.8);break
   }
   case 3:{ // braided knot in a tubular neighbourhood
    const a=phi*(b%2+2)+v*.35,g=phi*(b%2===0?3:4)+h*.36+t*.36;
    const R=.81+.32*cos(g)+.19*r+d;
    x=R*cos(a);y=R*sin(a);z=.57*sin(g)+.26*r*cos(phi*k);ink=.68;break
   }
   case 4:{ // shards of axonometric architecture
    const g=Math.floor(v*7),a=g*1.55+t*.16,edge=u*4,i=Math.floor(edge),w=edge-i;
    const sx=(1-w)*cos(i*PI*.5)+w*cos((i+1)*PI*.5);
    const sy=(1-w)*sin(i*PI*.5)+w*sin((i+1)*PI*.5);
    x=.78*cos(a)+sx*(.4+p.n[g]*.52)+d*.3;y=r*1.07+.33*sin(a)+sy*.22+.09*e;z=.57*sin(a)+sy*.68;
    ink=.9+.28*cos(h*7);break
   }
   case 5:{ // double plume
    const a=h+k*phi*.46,swell=.25+.73*sin(phi+t*.47)**2;
    x=1.54*f+.33*swell*sin(a)+.14*sin(2*q+phi);
    y=swell*(.67*cos(a)+.19*cos(h*2+t)+d)+.33*sin(l-t*.5);z=swell*sin(h+.5*phi+t);
    ink=.68+.32*cos(a);break
   }
   case 6:{ // drifting bell, each meridian continues into a tendril
    const cap=Math.min(1,u/.39),tail=Math.max(0,(u-.39)/.61);
    const rad=(.58+.08*sin(t*1.55)+d)*sin(cap*PI/2)*(1-.66*tail);
    const a=h+tail*(1+sin(t+tail*7))+.22*t;
    x=rad*cos(a)+tail*(.46*sin(5*tail-t)+.18*sin(12*tail+q)+.08*e);
    y=1-.71*(1-cos(cap*PI*.5))+cap*.086*sin(k*h+t)+d-tail*(.69+.96*n);
    z=rad*sin(a)+.24*tail*cos(9*tail+q);ink=.77+n*.43;break
   }
   case 7:{ // earthquake traces
    const rid=f+.41*sin(q*.8);
    x=f*2.15;y=r*.73+(.29*sin(l*b+q)+.21*cos(l*k-q)+.55*e+d*2)/(1+rid*rid*8);
    z=r*.94+.14*sin(phi*3+t+v*6);break
   }
   case 8:{ // travelling fluted tunnel
    const a=l+v*2.1+t*.39,R=.09+1.68*v*v*(1+.11*cos(k*l+t)+d+.1*e);
    x=R*cos(a)+.45*sin(5*v+t*.76);y=R*sin(a)+.35*cos(5*v+t*.82);
    z=r+.12*sin(h*5-t*4);ink=.55+.65*(.5+.5*cos(h*4-t*3));break
   }
   case 9:{ // orbiting soap films
    const R=.34+.22*cos(h*b+t)+d+.13*e,a=phi+q;
    x=.86*sin(q)+R*cos(a);y=.58*cos(2*h+t*.42)+R*sin(a);z=.65*cos(q)+R*sin(phi*2);break
   }
   case 10:{ // folded butterfly
    const a=l+t*.12,R=.87+.26*r+.22*cos(l*k+h+t*.31)+d;
    x=1.32*R*sin(2*a+.36*r);y=R*cos(3*a+.48*r+.42*sin(t*.4));z=.56*cos(a*b+h)+.21*sin(q);ink=.7;break
   }
   case 11:{ // broken elastic lattice
    const X=j%2?r:f,Y=j%2?f:r,D=sqrt(X*X+Y*Y),wave=.3*cos(D*7-t);
    x=X*(1.24+wave)+d;y=Y*(.84+wave)+.14*sin(5*X+t);z=wave*2+.18*e;break
   }
   case 12:{ // prismatic caustics
    const side=3+b,a=phi+v*1.6+t*.28;
    const R=(.39+.72*v+d)/cos((l*side/T%1-.5)*T/side);
    x=R*cos(a)+.35*sin(q);y=R*sin(a);z=sin(h+2*phi)*.57;break
   }
   case 13:{ // fanning line segments through a moving focus
    const a=-1.52+3*v+.37*sin(t*.46),w=1.4+n*.51;
    x=w*f*cos(a)+.32*sin(q+f)+.16*d;y=w*f*sin(a)+.38*cos(2*h+t*.5);
    z=.76*r+.22*sin(t+f*3)+d;ink=.56+.72*z0;break
   }
   case 14:{ // star nursery, gaps between streams of particles
    const a=h+.46*z0+u*(1.45+p.curl)+t*.17,rad=.15+.96*u+.22*sin(h*b+t*.54)+d;
    x=rad*cos(a);y=rad*sin(a);z=.65*cos(q+u*3)+.38*r;
    ink=.3+.65*sin(17*l+t*2+q)**6+air;break
   }
   case 15:{ // sine map on a torus, projected into a fan of chaotic orbits
    let A=phi,B=h*.48+t*.23;
    for(let i=0;i<3;i++){B+=p.curl*sin(k*A+t*.24);A+=.64*sin(b*B-t*.38)}
    x=1.13*sin(A)+.25*cos(2*B)+d;y=.92*cos(B)+.16*sin(A);z=.81*cos(A)*sin(B);ink=.42;break
   }
  }
  const twist=p.skew*y+p.fold*sin(q*.62+z*2.2+x*1.82)+p.turb*sin(l*b+t)+d*.45;
  const c=cos(twist),sn=sin(twist);
  out[0]=(x*c-y*sn)*p.stretch;out[1]=x*sn+y*c;out[2]=z+.12*sin(l*2+q)+d;
  out[3]=ink*(p.style===1?.4+1.1*(.5+.5*cos(v*19+t)):.68+.55*n)
 }
 function dust(p){return p.id===14||p.id===2?1:p.style===2?.52:.03}
 function render(g,w,h,dt,live,light,prefs,bass,mid,air,beat,amp,background,view){
  initialize();
  const lite=prefs.quality==='eco'||glFailed||(prefs.quality!=='fine'&&w<=1000);
  if(!count||cols!==(lite?72:128))reset(lite);
  if(!renderer&&!glFailed&&!lite){try{renderer=initGL()}catch{glFailed=true}}
  trackMouse(dt);
  const drive=clamp((prefs.drive??68)/100);
  const dtPulse=Math.min(dt,.045);
  for(const p of pulses)p.age+=dtPulse;
  while(pulses.length&&pulses[0].age>=1.55)pulses.shift();
  if(live){
   carry=Math.min(.067,carry+dt);cool-=dt;
   // Detect a new attack once, then let its wave propagate through the mesh.
   peak=Math.max(peak*Math.exp(-dt*2.7),beat);
   if(beat>.075&&beat>=peak&&cool<=0){shock=clock*1.7;kick=Math.min(1,.32+beat);cool=.19}
   while(carry>=1/90){
    clock+=(.69+.6*mid+.32*kick)/90;
    simulate(bass,mid,air,amp);carry-=1/90;kick*=.952
   }
   phase+=dt*(rush?1.52:(.96+.29*kick)/(prefs.interval||9));
   if(phase>=1)advance()
  }
  const m=smooth(clamp((phase-.19)/.78)),morph=4*m*(1-m);
  const lens=mouse.a,rad=Math.min(w*.31,h*.357)*(1+.065*bass+.066*kick);
  const mx=(mouse.x*w-view.x)/(rad*view.zoom),my=(view.y-mouse.y*h)/(rad*view.zoom);
  for(const p of pulses){
   p.cx=(p.x*w-view.x)/(rad*view.zoom);p.cy=(view.y-p.y*h)/(rad*view.zoom);
   p.wave=p.age*2.7;p.force=(1-p.age/1.55)**2*(.22+.33*drive)
  }
  const yaw=.45*sin(clock*.33)+.22*cos(clock*.17)+.13*lens*mx;
  const pitch=.37*cos(clock*.43)+.11*lens*my,roll=a.tilt+(b.tilt-a.tilt)*m+.12*sin(clock*.46);
  const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch),sp=sin(pitch),cr=cos(roll),sr=sin(roll);
  const dots=clamp(dust(a)*(1-m)+dust(b)*m+drive*kick*.63);
  const velocity=drive*(.37*bass+.7*kick+.21*mid);
  const bloom=kick*drive*(.18+.3*bass);
  for(let j=0,k=0;j<rows;j++){
   const v=j/(rows-1),blend=clamp(m+morph*.23*sin(v*5.2+clock*.46));
   const arc=morph*.34*sin(T*v+clock*.43);
   for(let i=0;i<cols;i++,k++){
    const u=i/(cols-1),d=heights[k]*(.52+drive),e=amp[Math.floor(u*145)]||0;
    form(left,a,u,v,j,d,e,air);
    if(m>0)form(right,b,u,v,j,d,e,air);
    const x=left[0]+(right[0]-left[0])*blend+arc*cos(u*T);
    const y=left[1]+(right[1]-left[1])*blend+arc*sin(u*T);
    const z=left[2]+(right[2]-left[2])*blend;
    const depth=cy*z-sy*x,X=cy*x+sy*z,Y=cp*y-sp*depth,Z=sp*y+cp*depth;
    const scale=(1+.09*e+.04*air)/(1-.19*Z);
    let px=(X*cr-Y*sr)*scale,py=(X*sr+Y*cr)*scale;
    let ink=left[3]+(right[3]-left[3])*blend;
    // A kick opens a spiral in depth. Harmonics add much finer ripples.
    if(velocity>.003){
     const dist=px*px+py*py;
     const force=velocity*(.21*sin(dist*3.1-clock*3+Z)+air*.12*cos(15*u+clock*5+v*12));
     const sx=px;
     px+=py*force+px*bloom;
     py-=sx*force-py*bloom;
     ink+=.36*velocity*e
    }
    for(let n=0;n<pulses.length;n++){
     const p=pulses[n],dx=px-p.cx,dy=py-p.cy,D=sqrt(dx*dx+dy*dy)+.001;
     const band=(D-p.wave)*6;
     if(Math.abs(band)>4)continue;
     const push=p.force*Math.cos(band*1.6)/(1+band*band);
     px+=push*(dx-.4*dy)/D;py+=push*(dy+.4*dx)/D;ink+=Math.abs(push)
    }
    if(lens>.002){
     const dx=mx-px,dy=my-py,D=dx*dx+dy*dy;
     const force=lens/(1+6.6*D+8*D*D);
     px+=force*(dx*.48-dy*.31+mouse.dx*1.85);
     py+=force*(dy*.48+dx*.31-mouse.dy*1.85);
     ink*=1+force
    }
    xyz[4*k]=px;xyz[4*k+1]=py;xyz[4*k+2]=Z;
    xyz[4*k+3]=clamp(ink*(.38+.17*Z+.16*e+.13*kick)*(lite?1.58:1.04)*(1-.18*dots))
   }
  }
  frame++;g.save();g.globalAlpha=1;
  if(renderer&&!lite)renderer.draw(g,w,h,rad,light,dots);
  else{
   g.translate(w/2,h/2);g.strokeStyle=g.fillStyle=light?'#080808':'#f6f6f6';g.lineWidth=.96;
   for(let j=0;j<rows;j++){
    const k=j*cols*4;
    g.beginPath();g.globalAlpha=xyz[k+4*(cols>>1)+3];
    for(let i=k;i<k+cols*4;i+=4)g.lineTo(xyz[i]*rad,-xyz[i+1]*rad);
    g.stroke();
    if(dots>.05){
     g.globalAlpha=.76*dots;
     for(let i=k;i<k+cols*4;i+=16)g.fillRect(xyz[i]*rad,-xyz[i+1]*rad,1.55,1.55)
    }
   }
  }
  g.restore();
  // Satellites drift off the material and return as the patch transforms.
  g.save();g.translate(w*.5,h*.5);g.fillStyle=g.strokeStyle=light?'#030303':'#fff';g.lineWidth=.65;
  const n=lite?94:315;
  for(let j=0;j<n;j++){
   const k=(j*337%count)*4,seed=a.n[j]+(b.n[j]-a.n[j])*m,z=a.n[j+320]+(b.n[j+320]-a.n[j+320])*m;
   const v=(z+clock*(.07+.15*seed))%1,fall=v*v*(.1+seed*.82+kick*.46);
   const x=xyz[k]*rad,y=-xyz[k+1]*rad,dx=x*fall,dy=y*fall;
   g.globalAlpha=clamp(sin(v*PI)*(.34+.68*z+.24*air));
   if(seed>.72||dots>.7){
    const len=.02+.1*dots+.22*kick;
    g.beginPath();g.moveTo(x+dx,y+dy);g.lineTo(x+dx*(1-len),y+dy*(1-len));g.stroke()
   }
   const size=.68+z*z*(1+air+kick);
   g.fillRect(x+dx,y+dy,size,size)
  }
  g.restore()
 }
 return {render,skip,pointAt,pulse,get moving(){
  if(pulses.length)return true;
  return mouse.over?(mouse.a<.998||Math.abs(mouse.tx-mouse.x)+Math.abs(mouse.ty-mouse.y)+Math.abs(mouse.dx)+Math.abs(mouse.dy)>.0005):mouse.a>.002
 },get stats(){return {frame,count,mode:renderer&&cols>72?'WebGL2':'Canvas',shape:a?.id,name:families[a?.id],seed:a?.seed,
  position:phase,hover:mouse.a,energy:speed?speed.reduce((total,x)=>total+x*x,0)/count:0}}}
})();
