const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
 const p=await browser.newPage({viewport:{width:1296,height:812}});
 await p.setContent('<style>body{display:grid;grid-template-columns:repeat(3,420px);gap:10px;background:#151515;margin:8px}canvas{width:420px;height:256px}</style><canvas id="vu" style="display:none"></canvas>');
 await p.addScriptTag({path:'art.js'});
 await p.evaluate(()=>{
  for(let i=0;i<9;i++){
   let c=document.createElement('canvas');c.width=840;c.height=512;document.body.append(c);
   let count=0;while(visual.index!==i&&count++<80){visual.skip(false);visual.render(c,0,new Uint8Array(2048),new Uint8Array(2048),0,false,false)}
   if(count>80)throw Error('Missing scene '+i);
   visual.render(c,.01,new Uint8Array(2048),new Uint8Array(2048),.05,false,i%2!==0,{effect:'grain',flow:'scenes'})
  }
 });
 await p.screenshot({path:'refs/scenes.png'});
 }finally{await browser.close()}
})()
