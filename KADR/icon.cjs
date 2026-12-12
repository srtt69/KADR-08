const fs=require('node:fs'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:256,height:256}});
 await page.setContent('<style>body{margin:0}</style>'+fs.readFileSync('mark.svg','utf8'));
 const png=await page.screenshot(),head=Buffer.alloc(22);
 head.writeUInt16LE(1,2);head.writeUInt16LE(1,4);head.writeUInt16LE(1,10);head.writeUInt16LE(32,12);
 head.writeUInt32LE(png.length,14);head.writeUInt32LE(22,18);
 fs.writeFileSync('mark.ico',Buffer.concat([head,png]));await browser.close()
})()
