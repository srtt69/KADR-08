const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{spawn}=require('node:child_process');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dir=path.resolve(process.argv[2]),mode=process.argv[3]||'offline';
 if(!dir.split(path.sep).includes('.tests'))throw Error('Use an isolated .tests copy');
 const exe=path.join(dir,'KADR-08.exe');
 const guestFiles=path.join(dir,'guest-temp');
 const userData=path.join(dir,'data');
 const settings=path.join(userData,'settings.json');
 const hashLibrary=()=>require('node:crypto').createHash('sha256').update(
   fs.readdirSync(userData,{recursive:true}).sort().filter(f=>fs.statSync(path.join(userData,f)).isFile())
   .map(f=>f+':'+require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(userData,f))).digest('hex')).join('|')
 ).digest('hex');
 if(mode==='locked'){
   const file=path.join(userData,'profile.dat');
   fs.writeFileSync(file,'DAMAGED_PROFILE',{flag:'wx'})
 }
 if(mode==='guest'){
   fs.mkdirSync(guestFiles,{recursive:true});
   if(!fs.existsSync(settings))fs.writeFileSync(settings,JSON.stringify({name:'PRIVATE_MARKER',likes:['private-id']}));
 }
 const original=mode==='guest'?hashLibrary():null;
 const proc=spawn(exe,mode==='guest'?['--serve','--guest']:['--serve'],{cwd:dir,windowsHide:true,env:{...process.env,...(mode==='guest'?{TEMP:guestFiles,TMP:guestFiles}:{}),PYTHONHOME:'',PYTHONPATH:'',PATH:process.env.WINDIR+'\\System32'}});
 const exit=new Promise(ok=>proc.on('exit',ok));
 let browser,errors=[];
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:mode==='fallback'?['--mute-audio','--disable-webgl']:['--mute-audio']});
  fs.mkdirSync('refs',{recursive:true});
  const p=await browser.newPage({viewport:{width:1360,height:840}});
  p.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message)});
  p.on('requestfailed',r=>{if(r.url().includes('127.0.0.1')&&r.failure().errorText!=='net::ERR_CONNECTION_REFUSED')console.log('failed',r.url().slice(0,40),r.failure().errorText)});
  p.setDefaultTimeout(5000);
  for(let n=0;n<40;n++){if(proc.exitCode!==null)throw Error('server not running');try{await p.goto('http://127.0.0.1:17866/');break}catch{await wait(250)}}
  const click=s=>p.locator(s).first().click(),tab=i=>click('#pages button:nth-child('+i+')'),snap=s=>p.screenshot({path:'refs/'+s+'.png'});
  await p.waitForFunction(()=>local.length>0||document.querySelector('#title').textContent);await wait(480);
  console.log('catalog',await p.evaluate(()=>[local.length,log.length]));
  await snap(mode==='check'?'player':'display');
  if(mode==='local06'){
    assert.equal(await p.locator('#identity,#accountOpen,#accountSettings').count(),0);
    assert.equal(await p.inputValue('#provider'),'all');
    assert.equal(await p.locator('#mixList .entry').count(),3);
    await p.mouse.move(391,381);
    await p.waitForFunction(()=>SIGNAL.stats.hover>.96);
    await p.mouse.move(1142,380);
    await p.waitForFunction(()=>SIGNAL.stats.hover<.02);
    await p.mouse.click(442,360);
    await p.mouse.move(1100,310);
    await p.waitForFunction(()=>SIGNAL.stats.hover<.02&&SIGNAL.moving);
    await p.waitForFunction(()=>!SIGNAL.moving);
    const seeds=await p.evaluate(()=>{
      const stats=[];
      for(let i=0;i<16;i++){
        visual.render(canvas,1/60,bins,wave,0,false,false,prefs);
        stats.push(SIGNAL.stats);visual.skip(false)
      }
      return stats
    });
    assert.equal(new Set(seeds.map(v=>v.shape)).size,16);
    assert.equal(new Set(seeds.map(v=>v.seed)).size,16);
    await click('#mixPlay');await p.waitForFunction(()=>active&&SIGNAL.stats.energy>0);
    await click('#bottomLike');await click('#next');await p.waitForFunction(()=>!transitioning&&queue.length===3);
    await snap('mix06');
    await click('#play');
    const requests=[];
    await p.route('**/radio',route=>route.fulfill({json:[{id:'00000000000',artist:'Artist',title:'Discovery'}]}));
    await click('#mixModes button:last-child');await p.waitForFunction(()=>mix.length===1&&mix[0].title==='Discovery');
    await p.route('**/suggest',route=>route.fulfill({json:[]}));
    await p.route('**/search',async route=>{
     const {provider,query,kind}=JSON.parse(route.request().postData());
     requests.push([provider,kind,query]);
     if(provider==='deezer')return route.fulfill({status:502,json:{error:'No network'}});
     const title=provider==='ytmusic'||provider==='yandex'?'Shared':'Track '+provider;
     const item={id:'a'+provider,artist:'Artist',title,album:'Record',seconds:120,detail:'Record',url:'https://example.com/',indexOnly:['apple','spotify','yandex'].includes(provider)};
     if(kind==='albums')return route.fulfill({json:[{...item,title:'Album '+provider,kind:'album'}]});
     return route.fulfill({json:[item]})
    });
    await tab(3);await p.fill('#term','Demo');await p.keyboard.press('Enter');
    await p.waitForFunction(()=>!$('.sourceLine').innerText.includes('Поиск…'));
    assert.equal(new Set(requests.map(r=>r[0])).size,7);
    assert.equal(await p.locator('#matches .entry').count(),5);
    assert.equal(await p.locator('#matches .entry .text b').getByText('Shared').count(),1);
    await snap('search06');
    await click('#kinds button:nth-child(2)');
    await p.waitForSelector('#matches .tile:has-text("Album apple")');
    await p.locator('#matches .tile:has-text("Album apple")').click();
    await p.waitForSelector('#matches .entry');
    assert(requests.some(r=>r[0]==='apple'&&r[1]==='album'&&r[2]==='aapple'));
    await p.selectOption('#provider','ytmusic');
    await p.evaluate(async()=>{for(let i=0;i<7;i++){term.value='example '+i;await search()}});
    await p.fill('#term','');await p.focus('#term');
    await p.waitForSelector('#suggestions [role=option]');
    assert.equal(await p.locator('#suggestions [role=option]').count(),5);
    await click('#suggestions .hintRow button:last-child');
    assert.equal(await p.evaluate(()=>recent.length),4);
    await click('#eraseRecent');
    assert.equal(await p.evaluate(()=>recent.length),0);
    await p.evaluate(()=>flush());await p.reload();await p.waitForFunction(()=>local.length===3);
    assert.deepEqual(await p.evaluate(()=>[recent.length,likes.length]),[0,1]);
    console.log('Local, mix, discovery, SIGNAL, search, partial failures, album routing and history passed')
  }else if(mode==='guest'){
    await p.waitForSelector('#guestBadge');
    assert(await p.evaluate(()=>guest&&local.length===0&&!likes.length&&!log.length));
    assert(!((await p.content()).includes('PRIVATE_MARKER')));
    const demo=fs.readdirSync(userData,{recursive:true}).find(f=>f.endsWith('.mp3'));
    await p.setInputFiles('#files',path.join(userData,demo));
    await p.waitForFunction(()=>local.length===1);
    await click('#play');await p.waitForFunction(()=>active&&current.audio.currentTime>.25);
    await click('#bottomLike');await click('#play');
    await click('#settings');assert(await p.isVisible('#guestHint'));await click('#optionsClose');
    await p.evaluate(()=>flush());await p.reload();
    await p.waitForFunction(()=>local.length===1);
    assert(await p.evaluate(()=>likes.length===1&&guest));
    assert.equal(await p.evaluate(async()=>{try{await api('download',{});return false}catch(e){return true}}),true);
    assert(await p.isHidden('#vaultOpen'));
    for(const action of ['backup','restore','recover','backups','account']){
     assert.equal(await p.evaluate(async path=>{try{await api(path,{});return false}catch{return true}},action),true)
    }
    const temporary=fs.readdirSync(guestFiles).find(f=>f.startsWith('kadr-guest-'));
    assert(temporary);assert(!fs.existsSync(path.join(guestFiles,temporary,'settings.json')));
  }else if(mode==='locked'){
    await p.waitForSelector('#vault[open]');
    assert.equal(await p.isVisible('#lockedNotice'),true);
    assert.equal(await p.isVisible('#backupTab'),false);
    assert.equal(await p.isVisible('#archiveFile'),true);
    await click('#recover');await p.waitForFunction(()=>document.querySelector('#vaultStatus').textContent.length>0);
    assert.equal(fs.readFileSync(path.join(userData,'profile.dat'),'utf8'),'DAMAGED_PROFILE')
  }else if(mode==='fallback'){
    await click('#play');
    await p.waitForFunction(()=>active&&SIGNAL.stats.frame>8&&SIGNAL.stats.energy>0);
    assert.deepEqual(await p.evaluate(()=>[SIGNAL.stats.mode,SIGNAL.stats.count]),['Canvas',1728])
  }else if(mode==='transfer'){
    p.setDefaultTimeout(20000);
    await click('#play');await p.waitForFunction(()=>active&&SIGNAL.stats.frame>=16&&SIGNAL.stats.energy>0);
    console.log('SIGNAL',await p.evaluate(()=>SIGNAL.stats));await snap('signal04');
    const before=await p.evaluate(()=>SIGNAL.stats.shape);
    await click('#sceneNext');await p.waitForFunction(shape=>SIGNAL.stats.shape!==shape,before);
    await click('#expand');await p.waitForFunction(()=>!!document.fullscreenElement);
    await wait(600);await snap('signalFull04');await p.keyboard.press('Escape');
    await p.evaluate(()=>document.fullscreenElement?document.exitFullscreen():null);
    await click('#bottomLike');await click('#settings');
    await p.selectOption('#quality','eco');await p.waitForFunction(()=>SIGNAL.stats.count===1728);
    await click('#vaultOpen');await snap('vault04');
    const pass='demo transfer 04';
    await p.fill('#pass',pass);await p.fill('#passRepeat',pass);await click('#vaultSubmit');
    await p.waitForFunction(()=>document.querySelector('#vaultStatus').textContent.includes('.kadr'));
    const backup=await p.locator('#vaultStatus').textContent();
    const file=backup.split('\n').at(-1);
    assert(fs.existsSync(file));assert(fs.existsSync(path.join(userData,'profile.dat')));
    assert(!fs.existsSync(settings));
    await click('#vaultClose');await click('#optionsClose');await click('#bottomLike');
    assert.equal(await p.evaluate(()=>likes.length),0);
    await click('#settings');await click('#vaultOpen');await click('#restoreTab');
    await p.setInputFiles('#archiveFile',file);await p.fill('#pass','wrong password');
    p.on('dialog',d=>d.accept());
    await click('#vaultSubmit');await p.waitForFunction(()=>document.querySelector('#vaultStatus').textContent.includes('Неверный пароль'));
    assert.equal(await p.evaluate(()=>likes.length),0);
    await p.fill('#pass',pass);await click('#vaultSubmit');
    await p.waitForFunction(()=>document.querySelector('#vaultStatus')?.textContent.includes('Восстановлено'));
    await p.waitForFunction(()=>local.length===3&&likes.length===1);
    await click('#vaultClose');await click('#play');
    await p.waitForFunction(()=>active&&current.audio.currentTime>.25&&SIGNAL.stats.mode==='Canvas');
    console.log('Restored',await p.evaluate(()=>[likes.length,local.length,prefs.quality,SIGNAL.stats.count]));
    await snap('lite04')
  }else if(mode==='yandex'){
    p.setDefaultTimeout(22000);
    await tab(3);await p.selectOption('#provider','yandex');await click('#kinds button:nth-child(2)');
    await p.fill('#finder input','2hollis Pirouette');await p.press('#finder input','Enter');
    await p.waitForSelector('#matches .tile');await click('#matches .tile');
    await p.waitForFunction(()=>document.querySelectorAll('#matches .entry').length===16);
    const link=await p.locator('#matches .entry a').first().getAttribute('href');
    assert.match(link,/^https:\/\/music\.yandex\.ru\/album\/44979262\/track\//);
    await snap('yandex04');console.log('Yandex album',link)
  }else if(mode==='flow'){
    console.log('styles',await p.evaluate(()=>[document.styleSheets.length,canvas.clientWidth,canvas.width,document.body.className,document.styleSheets[0]?.cssRules.length]));
    if(!dir.includes('.tests'))throw Error('Use test folder');
    await p.evaluate(()=>{window.drawCount=0;window.initialCanvas=$('#art');
      const render=visual.render;visual.render=(...args)=>{drawCount++;render(...args)}});
    if(await p.evaluate(()=>state.monoTheme===0))await click('#theme');
    await p.evaluate(()=>playFrom(local[0],local.concat(Object.values(saved))));
    await p.waitForFunction(()=>active&&drawCount>20);
    await click('#fx');await p.selectOption('#flow','stream');
    await p.evaluate(()=>{$('#interval').value=4;$('#interval').oninput()});
    await snap('motion');await click('#fx');await wait(800);await snap('ambient');
    for(let i=1;i<=5;i++){
      await tab(i);if(i===2)await click('#shelves button:nth-child(4)');
      const count=await p.evaluate(()=>drawCount);
      await wait(670);
      assert(await p.evaluate(c=>drawCount>c+6&&initialCanvas===$('#art')&&canvas.width>650,count));
      await snap('ambient'+i);
      console.log('tab',i,await p.evaluate(()=>[visual.index,canvas.width,canvas.height]));
      await click('#expand');await p.waitForFunction(()=>!!document.fullscreenElement&&$('#glass').contains($('footer')));
      assert(await p.evaluate(()=>$('#glass').contains($('footer'))&&$('#glass').contains($('#expand'))));
      if(i===2){
        await p.mouse.move(260,350);await wait(3050);await snap('ambientFull');
        assert(await p.evaluate(()=>$('#glass').classList.contains('idle')));
        await p.mouse.move(360,250);await wait(430);await snap('ambientControls')
      }
      await click('#expand');await p.waitForFunction(()=>!document.fullscreenElement&&$('.chassis').contains($('footer')));
      assert(await p.evaluate(i=>page===i-1&&$('.chassis').contains($('footer')),i));
    }
    await click('#settings');await p.evaluate(()=>{backdrop.value=0;backdrop.oninput()});
    await click('#optionsClose');await wait(520);
    assert.equal(await p.evaluate(()=>getComputedStyle(canvas).opacity),'0');
    await click('#settings');await p.evaluate(()=>{backdrop.value=60;backdrop.oninput()});
    await p.selectOption('#lang','en');await snap('ambientSettings');await click('#optionsClose');
    await click('#theme');await tab(2);await wait(440);await snap('ambientLightList');
    await tab(1);await wait(680);await snap('ambientLight');
    await click('#fx');await p.selectOption('#flow','scenes');await click('#fx');
    await p.locator('#stage').dblclick();await p.waitForFunction(()=>!!document.fullscreenElement&&$('#glass').contains($('footer')));
    await click('#expand');await p.waitForFunction(()=>!document.fullscreenElement&&$('.chassis').contains($('footer')));
    await p.setViewportSize({width:1024,height:690});await wait(500);await snap('ambientSmall');
    await p.evaluate(()=>flush());await p.reload();await p.waitForFunction(()=>local.length>0);
    assert.deepEqual(await p.evaluate(()=>[prefs.flow,prefs.backdrop]),['scenes',60])
  }else if(mode==='online'){
    p.setDefaultTimeout(40000);
    await tab(3);await p.fill('#term','2hollis boy');await click('#kinds button:nth-child(2)');
    await p.waitForFunction(()=>!matches.textContent.includes('Поиск…'));
    console.log((await p.innerText('#matches')).slice(0,120));
    if(await p.locator('#matches .tile').count()){
      await click('#matches .tile');await p.waitForFunction(()=>!matches.textContent.includes('Поиск…'));
      console.log((await p.innerText('#matches')).slice(0,220));await snap('album');
      await click('#matches .text');await p.waitForFunction(()=>!transitioning);
      await click('#matches .crumb button:has-text("В альбомы")');
      await p.waitForFunction(()=>page===1&&albums[0].ids.length>1&&lists.length===0);await tab(3);
      console.log('album audio',await p.evaluate(()=>[active,current?.track.title,$('#alert').textContent]));
    }
    await p.fill('#term','Kevin MacLeod Cipher');await click('#kinds button:first-child');
    await p.waitForFunction(()=>!matches.textContent.includes('Поиск…'));console.log((await p.innerText('#matches')).slice(0,150));
    await click('#matches .text');await p.waitForFunction(()=>!transitioning);
    console.log('audio',await p.evaluate(()=>[active,current?.track.title,$('#alert').textContent]));
    await tab(1);await p.waitForFunction(()=>active&&current.audio.currentTime>.4&&current.track.title==='Cipher'&&bins.some(v=>v>20));
    await p.evaluate(()=>current.audio.currentTime=63);await p.waitForFunction(()=>current.audio.currentTime>63.3);
    await tab(3);await click('#matches .entry button[title="В любимые"]');
    await tab(2);await click('#shelves button:nth-child(1)');await p.waitForSelector('#shelf .entry');
    console.log('network',await p.evaluate(()=>[current.audio.duration,current.audio.currentTime,local.length,likes.length]));
    await tab(3);await p.fill('#term','2holl');
    await p.waitForSelector('#suggestions button',{timeout:14000});
    console.log('typeahead',await p.innerText('#suggestions'));
    await p.press('#term','Escape');await p.fill('#term','');
    await p.selectOption('#provider','apple');await p.fill('#term','2hollis Pirouette');await click('#kinds button:nth-child(2)');
    await click('#matches .tile');await p.waitForSelector('#matches .entry');console.log('Apple tracks',await p.locator('#matches .entry').count());
    assert.equal(await p.locator('#matches .entry').count(),16);
    await click('#matches .entry .key');await p.waitForSelector('#matches .entry');assert.equal(await p.inputValue('#provider'),'youtube');
    await click('#matches .crumb .lead button, #matches .crumb .grow button');
    await p.fill('#term','');await p.selectOption('#provider','archive');await p.fill('#term','techno');await click('#finder button');
    await click('#matches .tile');await click('#matches .entry .text');await tab(1);
    await p.waitForFunction(()=>current?.track.provider==='archive'&&current.audio.currentTime>.2);
    console.log('Archive',await p.evaluate(()=>[current.track.title,current.audio.duration]));
    await p.evaluate(()=>flush());await p.reload();await p.waitForFunction(()=>local.length>0);
    assert(await p.evaluate(()=>albums[0].ids.every(id=>lookup(id))&&lists.length===0&&!!lookup(likes[0])));
  }else if(mode==='rev'){
    await tab(2);await click('#shelves button:nth-child(3)');
    console.log('restored',await p.evaluate(()=>[albums.length,lists.length,albums.map(a=>a.ids.filter(lookup).length)]));
    await click('#shelves button:nth-child(2)');await wait(300);await snap('albums2');
    await tab(5);await snap('stats2');await p.selectOption('#period','1');await snap('day2');
    assert.equal(await p.locator('.column').count(),24);
    await click('.profileTabs .tabs button:nth-child(2)');await tab(1);
    await p.evaluate(()=>playFrom(local[0],local));await p.waitForFunction(()=>active);await click('#expand');await p.waitForFunction(()=>!!document.fullscreenElement&&$('#glass').contains($('footer')));
    await p.setViewportSize({width:1920,height:1080});await click('footer #bottomLike');
    await p.mouse.move(380,400);await p.mouse.wheel(0,-100);await wait(400);
    console.log('volume',await p.inputValue('#vol'));
    await p.mouse.move(600,510);await snap('full2');
    await click('#fx');await p.selectOption('#effect','grain');await click('#fx');
    await click('#expand');await click('#settings');await snap('options2');await p.selectOption('#lang','en');await click('#optionsClose');
    await tab(5);await snap('english2');console.log('EN',await p.innerText('#pages'));
    await p.evaluate(()=>flush());await p.reload();await p.waitForFunction(()=>local.length>0);
    console.log('persist',await p.evaluate(()=>[prefs.lang,likes.length,Object.keys(saved).length]));
    assert.equal(await p.locator('html').getAttribute('lang'),'en');
    await tab(1);await click('#play');await click('#fx');await p.evaluate(()=>{$('#interval').value=4;$('#interval').oninput()});await click('#fx');
    const scene=await p.evaluate(()=>SIGNAL.stats.shape);
    await p.waitForFunction(i=>SIGNAL.stats.shape!==i,scene,{timeout:8500});
    for(let i=0;i<9;i++){await p.evaluate(()=>visual.skip(false));await wait(50)}
  }else if(mode==='libraryQA'){
    if(!dir.includes('.tests'))throw Error('Use test folder');
    p.setDefaultTimeout(45000);
    await tab(2);await click('#shelves button:nth-child(3)');
    const initial=await p.evaluate(()=>[log.length,lists.length,albums.length,likes.length]);
    console.log('Initial counts',initial);
    for(const [name,count] of [['Die Lit',19],['ASTROWORLD',17]]){
     await click('#shelves button:nth-child(2)');
     await p.locator('#shelf .tile').filter({hasText:name}).first().click();
     const found=await p.locator('#shelf .entry').count();console.log(name,found);
     assert.equal(found,count);
     await click('#shelf .entry .text');await tab(1);await p.waitForFunction(()=>!transitioning);
     const played=await p.evaluate(()=>[active,current?.track.album,current?.track.title,current?.audio.duration,$('#alert').textContent]);
     console.log('Playback',played);
     if(played[1]===name){
       await p.waitForFunction(()=>active&&current.audio.currentTime>.45&&bins.some(v=>v>20));await click('#play')
     }
     await tab(2)
    }
    await click('#shelf .entry button[title="Действия с треком"]');await click('#dialog button:has-text("Добавить в плейлист")');
    await click('#dialog button:has-text("Новый плейлист")');await p.fill('#dialog input','QA Mix');await click('#dialog button:has-text("Сохранить")');
    await click('#shelves button:nth-child(3)');assert.equal(await p.locator('#shelf .tile').count(),initial[1]+1);
    await p.evaluate(()=>flush());await p.reload();await p.waitForFunction(()=>queue.length>0);
    await tab(2);await click('#shelves button:nth-child(2)');await wait(450);
    await snap('albumsRestored');
    console.log('After restart',await p.evaluate(()=>[albums.length,lists.length,lists[0].name,albums.every(a=>a.ids.every(lookup)),!!lookup(lists[0].ids[0])]));
    await click('#shelves button:nth-child(3)');await click('#shelf .tile');assert.equal(await p.locator('#shelf .entry').count(),1)
  }else if(mode==='check'){
    await tab(2);await snap('library');await tab(4);await snap('eq-user');await tab(5);await click('.sorting button:last-child');await snap('profile');
    console.log(await p.evaluate(()=>[local.length,log.length,state.vol]));
  }else{
    await click('#play');await p.waitForFunction(()=>active&&bins.some(v=>v>25));
    await wait(1200);await snap('live');
    await click('#theme');await wait(400);await snap('white');await click('#theme');
    await p.evaluate(()=>{current.audio.currentTime=current.audio.duration-2.5});
    await p.waitForFunction(()=>active&&tail&&current.track.id===queue[0].id);
    await p.waitForFunction(()=>!tail);
    console.log('crossfade OK');
    await click('#next');await wait(800);
    await tab(4);await p.selectOption('#preset',{index:1});await wait(400);await snap('eq');
    await click('#banks button:nth-child(2)');await p.fill('#hz','580');await p.press('#hz','Enter');
    assert.equal(await p.evaluate(()=>state.rack.banks[1].bands[2].f),580);
    await click('#bypass');await click('#bypass');await tab(1);await click('#nowActions button');await click('#nowActions button:last-child');
    await click('#dialog button:has-text("Добавить в плейлист")');await click('#dialog button:has-text("Новый плейлист")');
    await p.fill('#dialog input','Проверка');await click('#dialog button:has-text("Сохранить")');
    await tab(2);await click('#shelves button:nth-child(1)');assert.equal(await p.locator('#shelf .entry').count(),1);
    await click('#shelves button:nth-child(3)');await click('#shelf .tile');assert.equal(await p.locator('#shelf .entry').count(),1);
    await click('#shelf .text');await p.waitForFunction(()=>queue.length===1);
    await tab(5);await click('.sorting button:last-child');await snap('profile');await click('#play');await wait(550);
    await p.reload();await p.waitForFunction(()=>local.length>0);
    assert.deepEqual(await p.evaluate(()=>[lists[0].name,likes.length,state.rack.banks[1].bands[2].f]),['Проверка',1,580]);
    await tab(2);await click('#shelves button:nth-child(2)');await click('#shelf .tile');await snap('library');
    if(mode==='disposable'&&dir.includes('.tests')&&dir.includes('disposable')){
     await click('#shelves button:nth-child(4)');
     const originalFiles=fs.readdirSync(userData,{recursive:true}).filter(f=>f.endsWith('.mp3')).map(f=>({
       file:path.join(userData,f),buffer:fs.readFileSync(path.join(userData,f))
     }));
     await click('#shelf .entry button[title="Действия с треком"]');await click('#dialog .danger');await click('#dialog .solid');
     await p.waitForFunction(()=>local.length===2);console.log('test deletion OK');
     const dropped=originalFiles.find(o=>!fs.existsSync(o.file));
     assert(dropped);
     await p.setInputFiles('#files',{name:path.basename(dropped.file),mimeType:'audio/mpeg',buffer:dropped.buffer});
     await p.waitForFunction(()=>local.length===3)
    }
    await p.setViewportSize({width:1024,height:690});await tab(1);await wait(300);await snap('small')
  }
  assert.deepEqual(errors,[]);await p.close();await Promise.race([exit,wait(6200)]);
  if(mode==='guest'){
    assert.equal(proc.exitCode,0);
    assert.equal(hashLibrary(),original);
    assert(!fs.readdirSync(guestFiles).some(f=>f.startsWith('kadr-guest-')));
    console.log('Verified guest isolation and temporary cleanup')
  }
  console.log('OK',mode)
 }finally{if(browser)await browser.close();if(proc.exitCode===null)proc.kill()}
})().catch(err=>{console.error(err);process.exitCode=1})
