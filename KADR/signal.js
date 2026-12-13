'use strict';
// A damped membrane wrapped around a moving spine. Neighbouring filaments
// exchange momentum, while the spectrum and transient peaks drive the surface.
const SIGNAL=(()=>{
 const tau=2*Math.PI,{sin,cos}=Math;
 let cols,rows,count,heights,speed,xyz,edges,renderer,glFailed=false;
 let clock=0,carry=0,position=0,accelerate=false,strike=0,frame=0;
 function shape(index){
  return {index,offset:Math.random()*tau, twist:Math.floor(Math.random()*4)+1,
          tilt:Math.random()*.6-.3,lobes:2+Math.floor(Math.random()*4)}
 }
 let a=shape(0),b=shape(1);
 function advance(){
  a=b;b=shape((a.index+1+Math.floor(Math.random()*3))%4);position=0;accelerate=false
 }
 function skip(live){if(live)accelerate=true;else advance()}
 function reset(lite){
  cols=lite?72:164; rows=lite?24:56; count=cols*rows;
  heights=new Float32Array(count);speed=new Float32Array(count);xyz=new Float32Array(3*count);
  const links=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const k=j*cols+i;
   links.push(k,j*cols+(i+1)%cols);
   if(i%4===0&&j+1<rows)links.push(k,k+cols)
  }
  edges=new Uint16Array(links);
  if(renderer)renderer.indices(edges)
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
  shader(gl.VERTEX_SHADER,'#version 300 es\n'+
   'layout(location=0) in vec3 p; uniform vec2 scale; out float depth; void main(){'+
   'gl_Position=vec4(p.xy*scale,0.,1.-.19*p.z); depth=.33+.22*p.z;}');
  shader(gl.FRAGMENT_SHADER,'#version 300 es\n'+
   'precision mediump float; in float depth; uniform float ink; out vec4 color; void main(){'+
   'float a=clamp(depth,.10,.7); color=vec4(vec3(ink*a),a);}');
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('WebGL link');
  gl.useProgram(program);
  const scale=gl.getUniformLocation(program,'scale'),ink=gl.getUniformLocation(program,'ink');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  function indices(values){gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,values,gl.STATIC_DRAW)}
  indices(edges);
  return {indices,draw(g,w,h,r,light){
   if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h;gl.viewport(0,0,w,h)}
   gl.clear(gl.COLOR_BUFFER_BIT);
   gl.uniform2f(scale,2*r/w,2*r/h);gl.uniform1f(ink,light?.02:.97);
   gl.bufferData(gl.ARRAY_BUFFER,xyz,gl.DYNAMIC_DRAW);
   gl.drawElements(gl.LINES,edges.length,gl.UNSIGNED_SHORT,0);
   g.drawImage(layer,0,0)
  }}
 }
 function simulate(bass,mid,air,beat,amp){
  const step=1/90;
  // Fixed integration interval, periodic along each loop and free at both ends.
  for(let j=0;j<rows;j++){
   const v=j/(rows-1),base=j*cols;
   const lower=j?base-cols:base,upper=j<rows-1?base+cols:base;
   const drive=(amp[Math.floor(v*157)]||0)*(.8+mid)*5.5;
   for(let i=0;i<cols;i++){
    const k=base+i,h=heights[k],u=tau*i/cols;
    const lap=heights[base+(i+1)%cols]+heights[base+(i+cols-1)%cols]+
       heights[lower+i]+heights[upper+i]-4*h;
    const pressure=drive*sin(u*3-clock*4+v*5)+bass*3*sin(2*u+clock*3)+
       air*2*cos(u*13+v*17-clock*7)+beat*16*cos(u-strike)*sin(v*Math.PI);
    speed[k]+=(lap*680-72*h-6.8*speed[k]+pressure)*step
   }
  }
  for(let k=0;k<count;k++)heights[k]+=speed[k]*step
 }
 const left=new Float32Array(3),right=new Float32Array(3);
 function point(out,p,u,v,d,t){
  const theta=u+p.offset+t*.16,s=theta*p.twist+t*.4;
  const wave=sin(p.lobes*theta-t*.58+v);
  const radius=.82+.17*wave+d;
  switch(p.index){
   case 0:{ // twisted ribbon
    const l=radius+.41*v*cos(s);
    out[0]=l*cos(theta)*1.23;out[1]=l*sin(theta);
    out[2]=v*.46*sin(s)+.31*wave;break
   }
   case 1:{ // folded shell
    const l=.76+.36*cos(v*2.35)+d+.08*wave;
    out[0]=l*cos(theta);out[1]=v*.81+.29*wave;
    out[2]=l*sin(theta)+.25*sin(v*4+t);break
   }
   case 2:{ // standing waves
    out[0]=1.25*cos(theta)+.23*v;
    out[1]=(.55+.35*v)*sin(theta*2+t*.22)+d+.14*wave;
    out[2]=.44*sin(s+v*2)+.32*v;break
   }
   case 3:{ // looped filaments
    const l=.89+.24*cos(3*theta+v)+.17*v+d;
    out[0]=l*cos(theta*2+v*.45);out[1]=l*sin(theta*2+v*.45);
    out[2]=.54*sin(3*theta+v)+.26*v;break
   }
  }
  out[1]+=p.tilt*out[0]
 }
 function render(g,w,h,dt,live,light,prefs,bass,mid,air,beat,amp,background){
  const lite=prefs.quality==='eco'||(prefs.quality!=='fine'&&(w<=1000||glFailed));
  if(!count||cols!==(lite?72:164))reset(lite);
  if(!renderer&&!glFailed&&!lite){
   try{renderer=initGL()}catch{glFailed=true}
  }
  if(live){
   carry=Math.min(.067,carry+dt);
   if(beat>.25)strike=clock*1.7;
   while(carry>=1/90){
    clock+=(.83+.48*mid)/90;
    simulate(bass,mid,air,beat,amp);carry-=1/90
   }
   position+=dt*(accelerate?1.35:(.95+.32*beat)/(prefs.interval||9));
   if(position>=1)advance()
  }
  const m=position*position*(3-2*position);
  const yaw=.71*sin(clock*.32)+.28,pitch=.43*cos(clock*.41)+.1;
  const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch),sp=sin(pitch);
  for(let j=0,k=0;j<rows;j++){
   const v=2*j/(rows-1)-1;
   for(let i=0;i<cols;i++,k++){
    const u=tau*i/cols,d=heights[k];
    point(left,a,u,v,d,clock);point(right,b,u,v,d,clock);
    const x=left[0]*(1-m)+right[0]*m,y=left[1]*(1-m)+right[1]*m,z=left[2]*(1-m)+right[2]*m;
    const depth=cy*z-sy*x;
    xyz[3*k]=cy*x+sy*z;
    xyz[3*k+1]=cp*y-sp*depth;
    xyz[3*k+2]=sp*y+cp*depth
   }
  }
  const radius=Math.min(w*.31,h*.358)*(1+.055*bass+.038*beat);
  frame++;g.save();g.globalAlpha=1;
  if(renderer&&!lite)renderer.draw(g,w,h,radius,light);
  else{
   g.translate(w/2,h/2);g.strokeStyle=light?'#080808':'#f6f6f6';
   g.lineWidth=lite?1.03:.78;
   for(let i=0;i<edges.length;i+=2){
    if(i%320===0){g.beginPath();g.globalAlpha=.31+.135*xyz[3*edges[i]+2]}
    const p=3*edges[i],q=3*edges[i+1],a=radius/(1-xyz[p+2]*.19),b=radius/(1-xyz[q+2]*.19);
    g.moveTo(xyz[p]*a,-xyz[p+1]*a);g.lineTo(xyz[q]*b,-xyz[q+1]*b);
    if(i%320===318||i+2===edges.length)g.stroke()
   }
  }
  g.restore()
 }
 return {render,skip,get stats(){return {frame,count,mode:renderer&&cols>72?'WebGL2':'Canvas',shape:a.index,position,
  energy:speed?speed.reduce((total,x)=>total+x*x,0)/count:0}}}
})();
