'use strict';
(()=>{
 if(guest||locked)return;
 const win=$('#identity'),box=$('#identityBody'),output=$('#identityMessage');
 const opener=$('#accountOpen'),settings=$('#accountSettings');
 const tr=(ru,en)=>language==='en'?en:ru;
 let info=null,busy=false,mustSave=false,backgroundJob=null,online=false;
 const call=(action,args={})=>api('account',{...args,action});
 function reason(e){
  const messages={
   auth:['Проверь ник, пароль или ключ восстановления.','Check your username, password or recovery key.'],
   nickname:['Ник начинается с буквы. Используй 3–24 латинские буквы, цифры и знак _.','Start with a letter. Use 3–24 English letters, digits or _.'],
   password:['Нужна длинная парольная фраза от 15 символов.','Use a passphrase of at least 15 characters.'],
   label:['Назови устройство, до 40 символов.','Enter a device name of up to 40 characters.'],
   code:['Вставь код подключения целиком.','Paste the complete server code.'],
   invite:['Создай новое приглашение на сервере. Оно действует 15 минут и работает один раз.','Create a fresh invitation on the host. It works once for 15 minutes.'],
   taken:['Этот ник уже занят на сервере.','This username is already taken on this server.'],
   expired:['Сеанс завершён. Войди заново.','Session ended. Please sign back in.'],
   rate:['Слишком много попыток. Подожди минуту.','Too many attempts. Wait a minute.'],
   full:['Достигнут лимит устройств. Отзови доступ на другом компьютере.','Device limit reached. Revoke a device from another computer.'],
   size:['Профиль слишком большой для синхронизации.','Profile is too large to sync.'],
   integrity:['Данные не прошли проверку. Профиль сохранён без изменений.','Integrity check failed. Your profile was left unchanged.'],
   network:['Сервер недоступен. Проверь адрес и подключение. Изменения хранятся на этом ПК.','Server unavailable. Check your connection and address. Changes stay on this PC.'],
   pin:['Сертификат сервера не совпал. Соединение остановлено.','Server certificate mismatch. Connection stopped.'],
   conflict:['Профиль изменён на другом устройстве. Повтори попытку.','Another device updated the profile. Try again.'],
   storage:['Проверь доступ к хранилищу Windows и свободное место.','Check Windows storage access and disk space.'],
   host:['Не удалось запустить сервер. Проверь адрес и порт 41808.','Could not start the host. Check the address and port 41808.'],
   busy:['Дождись завершения текущего действия.','Wait for the current action to finish.']
  };
  return tr(...(messages[e.message]||['Не удалось выполнить действие. Проверь данные и подключение.','Unable to complete the action. Check your details and connection.']))
 }
 function msg(value){
  output.textContent=value;
  if(value&&win.open)output.scrollIntoView({block:'nearest'})
 }
 function button(id,label,fn,cls='key'){
  const el=btn(label,fn,null,cls);el.id=id;return el
 }
 function para(value){box.append(node('p','',value))}
 function title(value){box.append(node('h4','',value))}
 function field(form,id,label,type='text',value=''){
  const line=node('label','',label),el=node('input');el.id=id;
  el.type=type;el.value=value;el.required=type!=='checkbox';el.autocomplete=type==='password'?'new-password':'off';
  el.spellcheck=false;el.maxLength=256;
  if(type==='checkbox'){line.className='choice';line.prepend(el)}else line.append(el);
  form.append(line);return el
 }
 function formButton(form,id,label){
  const el=button(id,label,null,'key solid submit');el.type='submit';form.append(el)
 }
 function showCode(id,value){
  const group=node('div','accountCode'),code=node('input');
  code.id=id;code.readOnly=true;code.value=value;code.onfocus=()=>code.select();
  const copy=button(id+'Copy',tr('Копировать','Copy'),async()=>{
   try{await navigator.clipboard.writeText(value);copy.textContent=tr('Скопировано','Copied')}
   catch{code.select();msg(tr('Нажми Ctrl+C.','Press Ctrl+C.'))}
  });
  group.append(code,copy);box.append(group)
 }
 function time(seconds){
  return new Date(seconds*1000).toLocaleString(language==='en'?'en-US':'ru-RU',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})
 }
 function badge(){
  opener.hidden=settings.hidden=false;
  opener.textContent=info.connected?'@'+info.name:L('Аккаунт');
  settings.textContent=opener.textContent;
  opener.className='key'+(info.connected?(online?' online':' offline'):'');
  opener.title=info.connected?(online?tr('Синхронизировано','Synced'):tr('Локальная копия','Local copy')):L('Аккаунт');
  $('#restoreTab').disabled=info.connected;$('#restoreTab').dataset.signed=String(info.connected);
  $('#restoreTab').title=info.connected?L('Сначала выйди из аккаунта.'):'';
 }
 async function job(fn){
  if(busy||mustSave)return;
  busy=true;msg(tr('Выполняется…','Working…'));
  const controls=[...win.querySelectorAll('button,input,select')].filter(el=>!el.disabled);
  for(const el of controls)el.disabled=true;
  try{
   if(backgroundJob)await backgroundJob;
   if(replacing)return;
   msg('');await fn()
  }catch(e){if(!mustSave)replacing=false;msg(reason(e))}
  finally{for(const el of controls)el.disabled=false;busy=false}
 }
 function reload(){
  sessionStorage.setItem('kadr-open-profile','1');
  location.reload()
 }
 async function transition(op,data){
  account();await flush();await api('settings',state);replacing=true;
  const result=await call(op,data);
  if(!result.recovery){
   if(result.offline)sessionStorage.setItem('kadr-signed-out','offline');
   reload();return
  }
  mustSave=true;box.replaceChildren();$('#identityClose').hidden=true;
  $('#identityTitle').textContent=tr('Ключ восстановления','Recovery key');
  para(tr('Сохрани этот ключ отдельно от пароля. Он даёт доступ к аккаунту. После закрытия окна посмотреть его снова нельзя.',
          'Keep this key separate from your password. It gives access to your account and will only be shown once.'));
  showCode('recoveryCode',result.recovery);
  const check=field(box,'keySaved',tr('Я сохранил ключ в безопасном месте','I saved the key somewhere safe'),'checkbox');
  const ok=button('finishAccount',tr('Перейти в профиль','Open profile'),reload,'key solid submit');
  ok.disabled=true;check.onchange=()=>ok.disabled=!check.checked;box.append(ok)
 }
 function tabs(view){
  box.replaceChildren();msg('');win.scrollTop=0;
  $('#identityTitle').textContent=info.connected?'@'+info.name:L('Аккаунт');
  const row=node('div','accountTabs');
  const list=info.connected?[['summary','Синхронизация','Sync'],['security','Безопасность','Security']]:
   [['login','Вход','Sign in'],['register','Регистрация','Register']];
  list.push(['host','Сервер','Host']);
  for(const [id,ru,en] of list)row.append(button('tab-'+id,tr(ru,en),()=>render(id),'key'+(view===id?' active':'')));
  box.append(row)
 }
 function login(mode,preset){
  const register=mode==='register',reset=mode==='reset';
  if(reset)title(tr('Восстановление доступа','Account recovery'));
  if(!info.host&&!preset&&register)para(tr('Первый запуск? Открой «Сервер», запусти его и создай приглашение.','First time? Open Host, start your server and create an invitation.'));
  const form=node('form');form.autocomplete='off';box.append(form);
  if(mode==='login'&&!info.host&&!preset)para(tr('Первый запуск? На основном компьютере открой «Сервер» и создай приглашение.','First time? Open Host on your main PC and create an invitation.'));
  const code=field(form,'serverCode',register?tr('Одноразовое приглашение','Single-use invitation'):tr('Код сервера','Server code'),'text',preset||(!register?info.host:''));
  code.placeholder='kadr1://…';
  const name=field(form,'accountNick',tr('Ник · 3–24 символа, a–z, 0–9, _','Username · 3–24 characters, a–z, 0–9, _'));
  name.maxLength=24;name.minLength=3;name.placeholder='kadr_user';
  const label=field(form,'deviceLabel',tr('Название устройства','Device name'),'text',tr('Мой компьютер','My PC'));label.maxLength=40;
  const recovery=reset?field(form,'oldRescue',tr('Ключ восстановления','Recovery key'),'password'):null;
  const password=field(form,'accountPassword',register||reset?tr('Новый пароль · от 15 символов','New password · 15+ characters'):tr('Пароль','Password'),'password');password.minLength=15;
  const confirmPass=register||reset?field(form,'accountRepeat',tr('Повтори пароль','Repeat password'),'password'):null;
  const bring=register?field(form,'importProfile',tr('Скопировать мой локальный профиль в аккаунт','Copy my local profile to this account'),'checkbox'):null;
  form.append(node('p','',reset?tr('Восстановление завершит все сеансы и заменит старый ключ.','Recovery ends all sessions and replaces the old key.'):
   tr('Синхронизируются имя, лайки, плейлисты, альбомы, любимые артисты и история. Музыкальные файлы остаются общими для этого ПК.',
      'Your display name, likes, playlists, albums, favorite artists and history sync. Music files stay shared on this PC.')));
  formButton(form,'accountSubmit',register?tr('Создать аккаунт','Create account'):reset?tr('Сменить пароль и войти','Reset and sign in'):tr('Войти','Sign in'));
  form.onsubmit=e=>{
   e.preventDefault();
   if(confirmPass&&password.value!==confirmPass.value){msg(L('Пароли не совпадают.'));return}
   job(()=>transition(mode,{code:code.value.trim(),name:name.value.trim(),password:password.value,
      label:label.value.trim(),importProfile:!!bring?.checked,recovery:recovery?.value}))
  };
  if(mode==='login')box.append(button('resetAccount',tr('Забыл пароль','Forgot password'),()=>render('reset',code.value),'secondary'))
 }
 function serverView(){
  if(!info.host){
   title(tr('Сервер на этом ПК','Host on this PC'));
   para(tr('Остальные устройства подключаются, пока плеер открыт. Выбери адрес домашней сети или VPN. Входящие подключения разрешай только в доверенной сети.',
           'Other devices connect while the player is open. Choose a LAN or VPN address. Allow inbound connections only on a trusted network.'));
   const line=node('label','',tr('Адрес','Address')),select=node('select');select.id='hostBind';
   for(const address of info.addresses){
    const option=node('option','',address==='127.0.0.1'?tr('Только этот компьютер','This computer only'):address);
    option.value=address;select.append(option)
   }
   line.append(select);box.append(line);
   const auto=field(box,'hostAuto',tr('Запускать вместе с плеером','Start with the player'),'checkbox');
   auto.checked=info.auto;
   box.append(button('hostStart',tr('Запустить закрытый сервер','Start private host'),()=>job(async()=>{
    info=await call('host',{bind:select.value,auto:auto.checked});render('host')
   }),'solid key submit'));return
  }
  box.append(node('div','sectionMark',tr('● Сервер запущен','● Host running')));
  title(tr('Код сервера для входа','Server code for sign-in'));
  showCode('hostCode',info.host);
  para(info.host.includes('://127.0.0.1:')?tr('Доступ только на этом компьютере. Для другого устройства выбери сетевой адрес при запуске сервера.',
       'Only accessible on this computer. Choose a LAN address at startup to connect other devices.'):
       tr('На втором устройстве выбери «Вход» и вставь этот код. Передавай его через доверенный канал.','Choose Sign in on the second device and paste this code. Share it through a trusted channel.'));
  box.append(button('hostInvite',tr('Создать приглашение','Create invitation'),()=>job(async()=>{
   const r=await call('invite');serverRefresh(r.invite)
  }),'solid key submit'));
  function serverRefresh(invite){
   $('#inviteBlock')?.remove();
   const marker=node('div');marker.id='inviteBlock';box.append(marker);
   title(tr('Одно приглашение · 15 минут','One invitation · 15 minutes'));
   showCode('inviteCode',invite);
   box.append(button('useInvite',tr('Зарегистрироваться на этом ПК','Register on this PC'),()=>render('register',invite),'key submit'));
   para(tr('Каждое новое приглашение отменяет предыдущее.','Each new invitation cancels the previous one.'));
   while(marker.nextSibling)marker.append(marker.nextSibling);
   marker.scrollIntoView({block:'nearest'})
  }
  box.append(button('hostStop',tr('Остановить сервер','Stop host'),()=>job(async()=>{
   info=await call('stop');online=false;badge();render('host')
  }),'secondary'))
 }
 function security(){
  title(tr('Смена пароля','Change password'));
  para(tr('Все остальные устройства выйдут из аккаунта. Будет создан новый ключ восстановления.','Other devices will be signed out. You will receive a new recovery key.'));
  const form=node('form');box.append(form);
  const old=field(form,'currentPassword',tr('Текущий пароль','Current password'),'password');
  const password=field(form,'newPassword',tr('Новый пароль · от 15 символов','New password · 15+ characters'),'password');password.minLength=15;
  const repeat=field(form,'repeatNew',tr('Повтори пароль','Repeat password'),'password');
  formButton(form,'changePassword',tr('Сменить пароль','Change password'));
  form.onsubmit=e=>{
   e.preventDefault();
   if(repeat.value!==password.value)return msg(L('Пароли не совпадают.'));
   job(()=>transition('password',{old:old.value,password:password.value}))
  };
  box.append(button('removeOpen',tr('Удалить аккаунт','Delete account'),()=>{
   tabs('security');title(tr('Удалить @','Delete @')+info.name+'?');
   para(tr('Профиль будет удалён с сервера. Это необратимо. Музыка и локальный профиль останутся на компьютере.',
           'Your profile will be permanently deleted from the server. Music files and your local profile will remain on this computer.'));
   const form=node('form');box.append(form);
   const pass=field(form,'removePass',tr('Текущий пароль','Current password'),'password');
   const verify=field(form,'removeConfirm',tr('Введи свой ник','Enter your username'));
   formButton(form,'removeSubmit',tr('Удалить безвозвратно','Delete permanently'));
   form.onsubmit=e=>{
    e.preventDefault();
    if(verify.value!==info.name)return msg(tr('Ник не совпадает.','Username does not match.'));
    job(()=>transition('remove',{password:pass.value}))
   }
  },'secondary'))
 }
 function summary(){
  box.append(node('div','sectionMark',tr('Последняя синхронизация','Last sync')+'   /   '+time(info.last)));
  box.append(button('syncNow',tr('Синхронизировать сейчас','Sync now'),()=>job(async()=>{
   await synchronize();if(replacing)return;render('summary');msg(tr('Профиль синхронизирован.','Profile synced.'))
  }),'key solid submit'));
  para(tr('Изменения отправляются в зашифрованном виде раз в минуту. Файлы музыки не передаются.',
          'Changes sync once per minute with end-to-end encryption. Audio files stay on your device.'));
  title(tr('Устройства','Devices'));
  const holder=node('div');holder.id='deviceRows';box.append(holder);
  holder.textContent=tr('Загрузка…','Loading…');
  call('devices').then(result=>{
   holder.replaceChildren();
   for(const device of result.devices){
    const current=device.id===info.device;
    const row=node('div','deviceRow'),meta=node('div');
    meta.append(node('b','',device.label),node('small','',time(device.seen)));row.append(meta);
    if(current)row.append(node('span','sectionMark',tr('Текущий','This device')));
    else row.append(button('revoke-'+device.id,tr('Отозвать','Revoke'),()=>{
     if(confirm(tr('Отозвать доступ устройства?','Revoke this device?')))job(async()=>{
      await call('revoke',{device:device.id});render('summary')
     })
    }));
    holder.append(row)
   }
  }).catch(e=>{holder.textContent=reason(e)});
  para(tr('Отзыв отключает дальнейший обмен. Для потерянного устройства смени и пароль.','Revocation stops future sync. For a lost device also change your password.'));
  const edit=button('updateServer',tr('Изменился адрес сервера','Server address changed'),()=>{
   tabs('summary');
   const code=field(box,'moveHost',tr('Новый код того же сервера','New code for the same host'),'text',info.code);
   box.append(button('confirmAddress',tr('Проверить и сохранить','Verify and save'),()=>job(async()=>{
    info=await call('address',{code:code.value});render('summary')
   }),'key solid submit'))
  },'secondary');
  box.append(node('div','codeTitle',tr('Код для второго устройства','Code for another device')));
  showCode('deviceCode',info.code);box.append(edit);
  box.append(button('signOut',tr('Выйти на этом ПК','Sign out on this PC'),()=>{
   if(!confirm(tr('Перед выходом плеер попробует синхронизировать профиль. Затем откроется локальный профиль.',
                  'Try to sync before signing out? Your local profile will then open.')))return;
   job(async()=>{
    try{await synchronize()}
    catch{if(!confirm(tr('Синхронизация недоступна. Выйти и потерять несохранённые на сервере изменения?',
                         'Sync unavailable. Sign out and lose changes not saved to the server?')))return}
    if(!replacing)await transition('logout',{})
   })
  },'key submit'))
 }
 function render(view,preset=''){
  tabs(view);
  if(view==='host')serverView();
  else if(view==='security')security();
  else if(view==='summary')summary();
  else login(view,preset)
 }
 function refreshFields(fields){
  const playing=current?.entry;
  if(playing){
   const item=fields.history.find(h=>h.event===playing.event);
   if(item){item.seconds=Math.max(item.seconds,playing.seconds);current.entry=item}
  }
  for(const key of ['likes','lists','albums','stars','history']){
   const list=state[key];list.length=0;for(const value of fields[key])list.push(value)
  }
  for(const id of Object.keys(saved))delete saved[id];
  Object.assign(saved,fields.saved);
  state.name=fields.name;
  if(shelf===3&&detail)detail=lists.find(p=>p.id===detail.id)||null;
  showTrack();if(page===4)profile();if(page===1)library()
 }
 async function synchronize(){
  try{
   account();await flush();
   const data=await call('sync');
   if(data.expired){
    replacing=true;
    sessionStorage.setItem('kadr-expired','1');reload();
    return
   }
   if(replacing)return;
   applying=true;
   await persist;
   const result=await call('apply',{ticket:data.ticket,state});
   refreshFields(result.fields);info.last=result.last;info.rev=result.rev;online=true;badge()
  }catch(e){online=false;badge();throw e}
  finally{applying=false}
 }
 function background(){
  if(!info?.connected||busy||backgroundJob||replacing||$('dialog[open]'))return;
  backgroundJob=synchronize().catch(e=>{
   if(['expired','pin','integrity'].includes(e.message))message(reason(e),7000)
  }).finally(()=>backgroundJob=null)
 }
 function open(){
  if(busy||!info)return;
  if($('#options').open)$('#options').close();
  win.showModal();render(info.connected?'summary':'login');
  if(info.warning)msg(reason(new Error(info.warning)))
 }
 opener.onclick=settings.onclick=open;
 $('#identityClose').onclick=()=>win.close();
 win.oncancel=e=>{if(busy||mustSave)e.preventDefault()};
 win.onclose=()=>{box.replaceChildren();msg('')};
 call('status').then(s=>{
  info=s;badge();
  if(sessionStorage.getItem('kadr-expired')||info.warning==='expired'){
   sessionStorage.removeItem('kadr-expired');
   message(tr('Доступ завершён. Открыт локальный профиль.','Session ended. Your local profile is open.'),7000)
  }
  if(sessionStorage.getItem('kadr-open-profile')){
   sessionStorage.removeItem('kadr-open-profile');go(4);
   if(sessionStorage.getItem('kadr-signed-out')){
    sessionStorage.removeItem('kadr-signed-out');
    message(tr('Выход выполнен только на этом ПК. Отзови сеанс с другого устройства.','Signed out locally. Revoke the session from another device.'),8000)
   }
  }
  if(info.connected){setTimeout(background,1200);setInterval(background,60000)}
 }).catch(()=>{})
})();
