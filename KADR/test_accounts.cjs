// Two independent KADR processes, two browser contexts and a loopback-only TLS host.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),
 assert=require('node:assert/strict'),{spawn}=require('node:child_process'),crypto=require('node:crypto');
const wait=t=>new Promise(r=>setTimeout(r,t));
const processes=[],errors=[],pages=[];
let browser;
async function launch(input,port){
 const dir=path.resolve(input);
 if(!dir.split(path.sep).includes('.tests')||fs.existsSync(path.join(dir,'account-test')))throw Error('Use two clean .tests copies');
 const proc=spawn(path.join(dir,'KADR-08.exe'),['--serve'],{cwd:dir,windowsHide:true,env:{...process.env,KADR_TEST_PORT:String(port),PYTHONHOME:'',PYTHONPATH:'',PATH:process.env.WINDIR+'\\System32'}});
 processes.push(proc);
 const page=await browser.newPage({viewport:{width:1360,height:840}});pages.push(page);
 page.setDefaultTimeout(13000);
 page.on('pageerror',e=>{errors.push(e.message);console.error('UI error',e.message)});
 page.on('dialog',d=>d.accept());
 for(let n=0;n<65;n++){
  if(proc.exitCode!==null)throw Error('Player exited');
  try{await page.goto('http://127.0.0.1:'+port+'/');break}catch{await wait(250)}
 }
 await page.waitForFunction(()=>local.length===3);
 await page.click('#pages button:nth-child(5)');await page.click('#accountOpen');return page
}
async function credentials(p,code,label,pass,register){
 if(code)await p.fill('#serverCode',code);
 await p.fill('#accountNick','Kadr_Test');await p.fill('#deviceLabel',label);await p.fill('#accountPassword',pass);
 if(register)await p.fill('#accountRepeat',pass);
 await p.click('#accountSubmit')
}
async function sync(p){
 await p.click('#syncNow');await p.waitForFunction(()=>document.querySelector('#identityMessage').textContent.includes('синхронизирован'))
}
(async()=>{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--mute-audio']});
 const a=await launch(process.argv[2],17921),b=await launch(process.argv[3],17922);
 const pass=crypto.randomBytes(24).toString('hex');
 fs.mkdirSync('refs',{recursive:true});
 await a.screenshot({path:'refs/account-login.png'});
 await a.click('#tab-host');await a.click('#hostStart');
 const code=await a.inputValue('#hostCode');assert(code.startsWith('kadr1://127.0.0.1:'));
 await a.click('#hostInvite');await a.click('#useInvite');
 await credentials(a,null,'Test PC',pass,true);
 await a.waitForSelector('#recoveryCode');
 assert((await a.inputValue('#recoveryCode')).startsWith('K08-'));
 await a.check('#keySaved');await a.click('#finishAccount');
 await a.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='@kadr_test');
 await a.click('#bottomLike');await a.click('#accountOpen');await sync(a);
 console.log('Registered, encrypted and synced');
 await credentials(b,code,'Test laptop',pass,false);
 await b.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='@kadr_test'&&likes.length===1);
 await b.evaluate(()=>{stars.push('Test artist');lists.push({id:crypto.randomUUID(),ids:[likes[0]],name:'Test mix'});save()});
 await b.click('#accountOpen');await sync(b);
 await b.click('#signOut');await b.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='Аккаунт'&&likes.length===0);
 await b.click('#accountOpen');await credentials(b,code,'Test laptop',pass,false);
 await b.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='@kadr_test'&&likes.length===1);
 await b.click('#accountOpen');
 await sync(a);
 assert.deepEqual(await a.evaluate(()=>[stars[0],lists[0].name]),['Test artist','Test mix']);
 await a.waitForFunction(()=>document.querySelectorAll('.deviceRow').length===2);
 await a.screenshot({path:'refs/account-devices.png'});
 await a.click('#deviceRows button');
 await a.waitForFunction(()=>document.querySelectorAll('.deviceRow').length===1);
 await b.click('#syncNow');await b.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='Аккаунт'&&likes.length===0);
 console.log('Two devices converged, revoked device blocked, local profile isolated');
 await a.click('#tab-security');await a.click('#removeOpen');await a.fill('#removePass',pass);await a.fill('#removeConfirm','kadr_test');await a.click('#removeSubmit');
 await a.waitForFunction(()=>document.querySelector('#accountOpen').textContent==='Аккаунт'&&likes.length===0);
 assert.deepEqual(errors,[]);console.log('Account deleted, local profile retained')
})().catch(async e=>{
 console.error(e.message.slice(0,320));
 for(const page of pages)try{console.log('UI status:',(await page.textContent('#identityMessage',{timeout:1000})).slice(0,140))}catch{}
 process.exitCode=1
}).finally(async()=>{
 if(browser)await browser.close();
 await wait(4300);
 for(const proc of processes)if(proc.exitCode===null)proc.kill()
})
