// Public-link sharing follows knowledge/share.js; never read inventory or backup.
export const BAG_PUBLIC_SHARE=Object.freeze({
  title:'나의 생존가방 | 바로대비',
  text:'준비는 한 번, 관리는 계속. 필요한 물품을 고르고 수량과 점검일을 관리하는 나만의 생존가방.',
  url:'https://barodaebi.pages.dev/bag/',
});

function initializeInstallShare(){
  const panel=document.querySelector('[data-bag-install-share]');
  if(!panel)return;
  const status=panel.querySelector('[data-bag-share-status]');
  const input=panel.querySelector('[data-bag-share-url]');
  const share=panel.querySelector('[data-bag-share]');
  const copy=panel.querySelector('[data-bag-copy]');
  const native=Boolean(globalThis.Capacitor?.isNativePlatform?.());
  input.value=BAG_PUBLIC_SHARE.url;
  const manual=()=>{
    input.focus();input.select();
    status.textContent='소개 링크를 선택했어요. 직접 복사해서 친구에게 보내세요.';
  };
  share.addEventListener('click',async()=>{
    // The existing Android shell has no Native Share plugin. Copy the public
    // URL instead of navigating the WebView or pretending an OS share worked.
    if(native||typeof navigator.share!=='function'){
      status.textContent='공유 메뉴 대신 링크 복사를 이용해 주세요. 카카오톡이나 문자로 보낼 수 있어요.';return;
    }
    share.disabled=true;
    try{
      await navigator.share({...BAG_PUBLIC_SHARE});
      status.textContent='선택한 앱에서 링크 전송 여부를 확인해 주세요.';
    }catch(error){
      status.textContent=error?.name==='AbortError'?'공유를 취소했어요.':'공유 창을 열지 못했어요. 링크 복사를 이용해 주세요.';
    }finally{share.disabled=false;}
  });
  copy.addEventListener('click',async event=>{
    if(!event.isTrusted || !copy.getClientRects().length)return;
    copy.disabled=true;
    try{
      if(typeof navigator.clipboard?.writeText!=='function')throw new Error('CLIPBOARD_UNAVAILABLE');
      await navigator.clipboard.writeText(BAG_PUBLIC_SHARE.url);
      status.textContent='링크를 복사했어요. 카카오톡이나 문자에 붙여 넣어 보내세요.';
    }catch{manual();}finally{copy.disabled=false;}
  });

}

function initializeHomeInstall(){
  const row=document.getElementById('home-install');
  if(!row || globalThis.Capacitor?.isNativePlatform?.())return;
  const mode=window.matchMedia('(display-mode: standalone)');
  const key='bag-install-dismissed';
  let dismissed=false,installed=false,pending=null;
  try{dismissed=localStorage.getItem(key)==='1';}catch{}
  function refresh(){row.hidden=dismissed||installed||mode.matches||navigator.standalone===true;}
  refresh();
  mode.addEventListener('change',refresh);
  window.addEventListener('beforeinstallprompt',event=>{
    if(row.hidden)return;
    event.preventDefault();
    pending=event;
  });
  document.getElementById('install-later').addEventListener('click',()=>{
    dismissed=true;pending=null;refresh();
    try{localStorage.setItem(key,'1');}catch{}
  });
  window.addEventListener('appinstalled',()=>{installed=true;pending=null;refresh();});
  row.querySelector('[data-bag-install]').addEventListener('click',async()=>{
    if(pending){
      const prompt=pending;
      pending=null;
      try{
        const choice=await prompt.prompt() || await prompt.userChoice;
        if(choice?.outcome==='accepted'){installed=true;refresh();}
        return;
      }catch{/* Fall back to the browser menu instructions below. */}
    }
    const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    let steps='브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요.';
    if(ios)steps='Safari에서 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택한 뒤 ‘추가’를 눌러 주세요.';
    else if(/Android/.test(navigator.userAgent))steps='Chrome 오른쪽 위의 메뉴(⋮)에서 ‘홈 화면에 추가’를 누른 뒤 ‘설치’ 또는 ‘추가’를 선택하세요.';
    document.getElementById('install-instructions').textContent=steps;
    document.getElementById('install-help').showModal();
  });
}

// A controller change never interrupts editing or a pending inventory write.
export async function registerBagPwa(isSaving=()=>false){
  if(globalThis.Capacitor?.isNativePlatform?.())return {native:true};
  if(!globalThis.isSecureContext||!('serviceWorker' in navigator))return null;
  let wasControlled=Boolean(navigator.serviceWorker.controller);
  const registration=await navigator.serviceWorker.register('/bag-lab/sw.js',{scope:'/bag-lab/',updateViaCache:'none'});
  const button=document.getElementById('pwa-update'),status=document.getElementById('pwa-status');
  const show=()=>{if(wasControlled&&registration.waiting){button.hidden=false;status.textContent='새 버전 준비됨 · 저장한 기록은 유지됩니다.';}};
  const watch=()=>{registration.installing?.addEventListener('statechange',show);show();};
  registration.addEventListener('updatefound',watch);
  watch();
  let controllerChanged=false;
  const mustWait=()=>isSaving()||Boolean(document.querySelector('dialog[open]'));
  button.addEventListener('click',()=>{
    if(mustWait()){status.textContent='입력 내용을 먼저 저장하거나 취소한 후 새 버전으로 전환하세요.';return;}
    if(controllerChanged)location.reload();
    else registration.waiting?.postMessage({type:'BAG_ACTIVATE'});
  });
  let reloading=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    // Initial installation can transiently expose registration.waiting. It must
    // not trigger a reload while the first screen is still initializing.
    if(!wasControlled){wasControlled=true;button.hidden=true;status.textContent='오프라인 앱 준비됨';return;}
    controllerChanged=true;
    button.hidden=false;
    if(!reloading&&!mustWait()){reloading=true;location.reload();}
  });
  window.addEventListener('online',()=>registration.update().catch(()=>{}));
  await registration.update().catch(()=>{});
  if(!registration.waiting)status.textContent=registration.active?'오프라인 사용 준비됨':'오프라인 사용 준비 중';
  return registration;
}

if(typeof document!=='undefined'){initializeInstallShare();initializeHomeInstall();}
