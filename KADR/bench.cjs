const {chromium}=require('playwright'),{spawn}=require('node:child_process'),path=require('node:path');
(async()=>{
 const dir=path.resolve(process.argv[2]);
 if(!dir.split(path.sep).includes('.tests'))throw Error('Use an isolated .tests copy');
 const proc=spawn(path.join(dir,'KADR-08.exe'),['--serve'],{cwd:dir,windowsHide:true});
 let browser;
 try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--mute-audio']});
 const p=await browser.newPage({viewport:{width:1360,height:840}});
 p.on('pageerror',e=>console.log(e.message));
 for(let i=0;i<35;i++){try{await p.goto('http://127.0.0.1:17866/');break}catch{await p.waitForTimeout(170)}}
 await p.waitForFunction(()=>local.length>0,null,{timeout:5000});
 await p.evaluate(()=>{window.framesDrawn=0;window.gaps=[];const render=visual.render;visual.render=(...args)=>{const t=performance.now();framesDrawn++;render(...args);gaps.push(performance.now()-t)}});
 await p.click('#play');await p.waitForFunction(()=>active);
 for(const [full,quality] of [[false,'auto'],[true,'auto'],[true,'eco']]){
   await p.evaluate(q=>{const el=document.querySelector('#quality');el.value=q;el.onchange()},quality);
   if(full&&quality==='auto'){await p.setViewportSize({width:1920,height:1080});await p.click('#expand');await p.waitForFunction(()=>!!document.fullscreenElement)}
   await p.waitForTimeout(750);
   await p.evaluate(()=>{window.t0=performance.now();framesDrawn=0;gaps=[]});
   await p.waitForTimeout(full?6000:3500);
   console.log(await p.evaluate(()=>{const t=performance.now();gaps.sort((a,b)=>a-b);return {mode:SIGNAL.stats.mode,quality:prefs.quality,count:SIGNAL.stats.count,fullscreen:!!document.fullscreenElement,size:[canvas.width,canvas.height],fps:(framesDrawn*1000/(t-t0)).toFixed(1),drawMedian:gaps[Math.floor(gaps.length/2)],p95:gaps[Math.floor(gaps.length*.95)]}}));
 }
 await p.close()
 }finally{if(browser)await browser.close();if(proc.exitCode===null)proc.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
