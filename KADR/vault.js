'use strict';
(()=>{
 const dlg=$('#vault'),form=$('#vaultForm'),statusText=$('#vaultStatus');
 const file=$('#archiveFile'),pass=$('#pass'),repeat=$('#passRepeat');
 let restoreMode=false,pending=false;
 $('#vaultOpen').hidden=guest;
 $('#lockedNotice').hidden=!locked;
 $('#vaultTabs').hidden=locked;
 $('#vaultClose').hidden=locked;
 function mode(restore){
  restoreMode=restore;
  form.reset();
  statusText.textContent='';
  $('#exportNote').hidden=$('#repeatLabel').hidden=restore;
  $('#restoreBox').hidden=!restore;
  repeat.required=!restore;file.required=restore;
  $('#backupTab').setAttribute('aria-pressed',String(!restore));
  $('#restoreTab').setAttribute('aria-pressed',String(restore));
  $('#vaultSubmit').textContent=L(restore?'Заменить фонотеку':'Создать копию')
 }
 function open(){mode(locked);dlg.showModal()}
 function freeze(value){
  pending=value;
  dlg.querySelectorAll('button,input').forEach(el=>el.disabled=value||el.dataset.signed==='true')
 }
 $('#vaultOpen').onclick=open;
 $('#vaultClose').onclick=()=>dlg.close();
 dlg.oncancel=e=>{if(locked||pending)e.preventDefault()};
 dlg.onclose=()=>{form.reset();statusText.textContent=''};
 $('#backupTab').onclick=()=>mode(false);
 $('#restoreTab').onclick=()=>mode(true);
 $('#showBackups').onclick=()=>api('backups').catch(e=>statusText.textContent=e.message);
 $('#recover').onclick=async()=>{
  freeze(true);
  try{await api('recover');location.reload()}
  catch{statusText.textContent=L('Предыдущий профиль недоступен. Выбери копию с паролем.');freeze(false)}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  if(pending)return;
  if(!restoreMode&&pass.value!==repeat.value){
   statusText.textContent=L('Пароли не совпадают.');return
  }
  if(restoreMode&&!confirm(L('Заменить текущую фонотеку этой копией?')))return;
  freeze(true);
  statusText.textContent=L('Проверка и обработка файлов…');
  try{
   account();
   if(restoreMode){
    ++runId;active=false;finishFade();release(current);current=null;status();
   }
   await flush();
   if(!locked)await api('settings',state);
   if(restoreMode){
    replacing=true;
    const body=new Blob([JSON.stringify(pass.value)+'\n',file.files[0]]);
    const response=await fetch('/restore',{method:'POST',headers:{'X-Volna':token},body});
    const result=await response.json();
    if(!response.ok)throw Error(L(result.error));
    sessionStorage.setItem('restored',JSON.stringify(result));
    location.reload();return
   }
   const result=await api('backup',{password:pass.value});
   statusText.textContent=L('Копия готова')+'  ·  '+result.count+'  /  '+(result.bytes/1048576).toFixed(1)+' MB\n'+result.file;
   form.reset();statusText.scrollIntoView({block:'nearest'})
  }catch(err){
   replacing=false;statusText.textContent=err.message;statusText.scrollIntoView({block:'nearest'})
  }finally{freeze(false)}
 };
 if(locked)open();
 else if(!guest&&sessionStorage.getItem('restored')){
  const result=JSON.parse(sessionStorage.getItem('restored'));sessionStorage.removeItem('restored');
  open();statusText.textContent=L('Восстановлено треков')+'  ·  '+result.count+'\n'+L('Прежняя фонотека')+'\n'+result.previous;statusText.scrollIntoView({block:'nearest'})
 }
})();
