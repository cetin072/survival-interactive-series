import {inspectionCalendar} from './calendar.mjs';
import {registerBagPwa} from './pwa.mjs';

import {shortage,localToday,dayDifference} from './logic.mjs';
import {batchStatus, inspectionOverview, nextCheckSummary, checkBatch, replaceBatch} from './inspection.mjs';
import {itemCard, unitLabel, taskRow, itemIcon, itemDetails, escapeHtml as esc} from './inventory-ui.mjs';
import {CATEGORIES,DATE_TYPES,MAX_BACKUP_BYTES,MAX_LOCATION_LENGTH,newId,newBatch,upsertItem,removeItem,removeBatch,stockChange,backupText,parseBackup,validateBag} from './personal.mjs';
import {saveBag,readBag,readPreviousBag,readRawRecord} from './storage.mjs';
import {GROUPS,CATALOG,FLASHLIGHT_CATALOG_ID,expectsMarkedDate,seedFor,entryStatus,catalogProgress} from './catalog.mjs';
import {PRESETS,previewPreset,applyPreset} from './presets.mjs';
import {categoryTiles,itemTiles} from './category-picker.mjs';
import {itemArticles} from './item-articles.mjs';
import {articleLink} from './inventory-ui.mjs';
const $=id=>document.getElementById(id);
const flashlightEntry=CATALOG.find(entry=>entry.id===FLASHLIGHT_CATALOG_ID);
let record=null, screen='bag', filter='all', busy=false, editBase=null, mode=null, itemId=null, activeBatchId=null, replacement=null;
let catalogGroup='food',familyCount=1; // ephemeral guidance only; NEVER modifies recorded inventory
let presetId=null,presetToday=null;
function drawPresets(){
  $('preset-cards').innerHTML=PRESETS.map(p=>`<button type="button" class="setting-row" data-preset="${esc(p.id)}">${esc(p.name)} · ${p.items.length}종 · ${p.budget}kg 참고 ›</button>`).join('');
}
function updatePresetSummary(){
  const rows=[...$('editor-body').querySelectorAll('[data-preset-row]')];
  const selected=rows.filter(row=>row.querySelector('[name="include"]').checked);
  const kept=selected.filter(row=>row.dataset.existing==='true').length;
  $('preset-summary').textContent=`새로 추가 ${selected.length-kept}종 / 기존 유지 ${kept}종 · 선택하지 않은 기존 물품도 유지`;
  for(const row of rows)for(const input of row.querySelectorAll('[name="target"],[name="inspection"]'))input.disabled=row.dataset.existing==='true'||!row.querySelector('[name="include"]').checked;
}
function message(text,failed=false){$('save-status').textContent=text.replaceAll('JSON 파일','백업 파일');$('save-status').classList.toggle('failure',failed);}
function readiness(){document.querySelectorAll('[data-ready]').forEach(el=>{el.disabled=!record||busy||el.hasAttribute('data-empty')||(el.id==='family-less'&&familyCount===1)||(el.id==='family-more'&&familyCount===8);});$('submit').disabled=busy;$('cancel').disabled=busy;}
function showScreen(next){
  $('preset-panel').close();
  if(next==='settings')openSetting(null);
  screen=next;
  document.querySelectorAll('[data-screen]').forEach(el=>{el.hidden=el.dataset.screen!==next;});
  document.querySelectorAll('[data-nav]').forEach(el=>{const active=el.dataset.nav===next;el.classList.toggle('active',active);el.setAttribute('aria-selected',String(active));el.tabIndex=active?0:-1;});
  window.scrollTo({top:0,behavior:'instant'});
}
function drawCatalog(bag){
  const stats=catalogProgress(bag);
  $('catalog-ready-count').textContent=`${stats.registered}/${stats.total}`;
  $('catalog-progress').value=stats.total?Math.round(stats.registered/stats.total*100):0;
  $('family-count').textContent=`${familyCount}명`;
  $('family-less').disabled=busy||!record||familyCount<=1;
  $('family-more').disabled=busy||!record||familyCount>=8;
  for(const group of GROUPS){
    const count=CATALOG.filter(e=>e.group===group.id && e.basic && entryStatus(e,bag).quantity>0).length;
    document.querySelectorAll('[data-packed="'+group.id+'"]').forEach(node=>node.textContent=count);
  }
  if(!sheet.open)return;
  $('sheet-title').textContent=GROUPS.find(g=>g.id===catalogGroup).label;
  $('catalog-items').innerHTML=itemTiles(catalogGroup,bag);
}
const sheet=$('catalog-panel'),editor=$('editor');
let pickerTrigger=null, pendingFocus=null;
function closePickerLayer(){
  if(history.state?.bagPicker)history.back();
}
function syncPicker(){
  const state=history.state?.bagPicker;
  if(editor.open && mode==='add')editor.close();
  if(state){
    catalogGroup=state.group;
    if(!sheet.open)sheet.showModal();
    drawCatalog(record.bag);
    if(state.entry){
      const entry=CATALOG.find(e=>e.id===state.entry);
      if(entry && !entryStatus(entry,record.bag).registered)openCatalogEditor(entry);
    }else if(pendingFocus){
      sheet.querySelector('[data-guide-add="'+pendingFocus+'"]')?.focus({preventScroll:true});pendingFocus=null;
    }
  }else{
    if(sheet.open)sheet.close();
    $('added-article').replaceChildren();
    if(pendingFocus?.startsWith('item:'))focusNotificationItem(pendingFocus.slice(5));
    else if(pickerTrigger)document.querySelector('#'+pickerTrigger.grid+' [data-guide-group="'+pickerTrigger.group+'"]')?.focus({preventScroll:true});
    pendingFocus=null;pickerTrigger=null;
  }
}
function openCatalogEditor(entry){
  openEditor('add',null,null,record,{...quickSeed(entry,familyCount),catalogId:entry.id,note:entry.note});
}
window.addEventListener('popstate',()=>{if(record)syncPicker();});
sheet.addEventListener('cancel',event=>{event.preventDefault();closePickerLayer();});
function draw(){
  if(!record)return;
  const bag=record.bag, today=localToday();
  const {rows, prioritized, tasks, next}=inspectionOverview(bag,today);
  $('first-card').hidden=false;
  $('empty-bag-guide').hidden=rows.length>0;
  document.querySelectorAll('[data-command="calendar"]').forEach(button=>button.hidden=!rows.length);
  $('picker-heading').textContent=rows.length?'더 담기':'무엇을 담을까요?';
  document.querySelectorAll('[data-mode="clear"]').forEach(button=>button.hidden=!rows.length);
  const soon=prioritized.filter(({status})=>status?.due && dayDifference(status.due,today)<=30);
  const short=rows.filter(({item})=>shortage(item)>0);

  const allButton=$('today-card').querySelector('[data-filter]');
  allButton.hidden=tasks.length<=3;
  $('today-card').hidden=!rows.length;
  $('today-card').querySelector('.section-heading').hidden=!tasks.length;
  $('bag-name').textContent=bag.bagName;
  $('needs-count').textContent=short.length;
  $('soon-count').textContent=soon.length;
  $('needs-count').parentElement.hidden=!short.length;
  $('soon-count').parentElement.hidden=!soon.length;
  $('upcoming-list').innerHTML=tasks.slice(0,3).map(taskRow).join('');
  $('next-check').textContent=rows.length+'종 기록 · '+nextCheckSummary(next,today);
  $('next-check').hidden=!!tasks.length;
  $('first-card').querySelector('[data-command="presets"]').textContent=rows.length?'추천 구성 보기 ›':'아직 생존가방을 안 쌌어요 → 추천 구성 보기';
  if($('item-detail').open)renderDetail();
  drawCatalog(bag);drawPresets();
  $('lead-note').textContent=`교체 검토일: 표시기한 ${bag.rotationLeadDays}일 전 · 기본 점검 주기 ${bag.inspectionMonths??6}개월`;
  const chosen=filter==='soon'?soon:filter==='short'?rows.filter(({item})=>shortage(item)>0):rows;
  $('item-list').innerHTML=chosen.map(row=>itemCard(row,bag,today)).join('')||'<div class="items-empty">해당하는 물품이 없습니다.</div>';
  document.querySelectorAll('.filters [data-filter]').forEach(el=>{const active=el.dataset.filter===filter;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));});
  $('panel-bag').setAttribute('aria-busy','false');
  readiness();document.querySelectorAll('[data-empty]').forEach(el=>{el.disabled=true;});
}
function options(values,current){return Object.entries(values).map(([key,value])=>`<option value="${esc(key)}" ${key===current?'selected':''}>${esc(value)}</option>`).join('');}
function field(label,name,type,value,extra=''){return `<label class="field">${esc(label)}<input name="${name}" type="${type}" value="${esc(value??'')}" ${extra}></label>`;}
function flashlightFields(location,required=false){
  return '<p class="form-help">손전등을 꺼내 직접 켜 보고, 다시 둘 자리를 적어 주세요.</p>'+
    '<label class="confirm-check"><input name="lightsUp" type="checkbox"> 이번에 직접 켜서 불빛을 확인했어요</label>'+
    field('손전등 보관 위치','storageLocation','text',location,
      `${required?'required ':''}maxlength="${MAX_LOCATION_LENGTH}" placeholder="현관 신발장 위에서 두 번째 칸"`);
}
function quickSeed(entry,people=1){
  const seed=seedFor(entry,people);
  return entry.name==='생수'?{...seed,name:'생수 500mL',unit:'병',target:2*seed.target}:seed;
}
function quickFields(seed){
  const draft=seed??{name:'',unit:'개',target:1,category:'other'};
  const flashlight=draft.catalogId===FLASHLIGHT_CATALOG_ID;
  const expectDate=expectsMarkedDate(draft);
  const units=['병','개','팩','장'];
  const direct=!units.includes(draft.unit);
  const nameField=field('물품 이름','name','text',draft.name,'required maxlength="80"');
  const unitFields=`<fieldset class="unit-chips"><legend>단위</legend>${[...units,'직접'].map(unit=>`<label><input type="radio" name="unitChoice" value="${unit}" ${(unit===draft.unit||(unit==='직접'&&direct))?'checked':''}>${unit}</label>`).join('')}</fieldset>
    <label class="field" id="custom-unit" ${direct?'':'hidden'}>단위 직접 입력<input name="unit" maxlength="12" value="${esc(draft.unit)}" required></label>`;
  const quantity=field(flashlight?'가방 속 수량':'수량','quantity','number',draft.target,'required min="0" max="9999" step="1"');
  return `<div class="quick-fields" data-batch="${newId()}">
  ${seed?`<strong class="selected-item">${itemIcon(draft.category)} <span id="selected-name">${esc(draft.name)}</span></strong>`:nameField}
  ${flashlight?flashlightFields():''}
  <div class="quantity-step"><button type="button" data-step="-1" aria-label="수량 줄이기">−</button>${quantity}<span id="step-unit">${esc(draft.unit)}</span><button type="button" data-step="1" aria-label="수량 늘리기">＋</button></div>
  ${seed?'':unitFields}
  ${expectDate?expiryFields(true):''}
  <details id="quick-details"><summary>자세히 입력</summary><div class="form-grid">${seed?nameField+unitFields:''}${expectDate?'':expiryFields(false)}<label class="field">분류<select name="category">${options(CATEGORIES,draft.category)}</select></label>
  ${field('목표 수량','target','number',draft.target,'required min="1" max="9999"')}
  ${field('넣은 날','packedAt','date',localToday(),dateRange)}${field('별도 점검일 (선택)','nextInspection','date','',dateRange)}
  <label class="field">표시기한 종류<select name="dateType">${options(datedTypes,'other')}</select></label></div></details></div>`;
}
const datedTypes=Object.fromEntries(Object.entries(DATE_TYPES).filter(([key])=>!['none','unknown'].includes(key)));
const dateRange='min="2000-01-01" max="2099-12-31"';
function expiryFields(expectDate){
  return field('제품 표시기한 (선택)','markedUntil','date','',dateRange+(expectDate?' autofocus':''))+
    `<label class="confirm-check"><input type="checkbox" name="noExpiry" ${expectDate?'':'checked'}> 날짜 없음</label>`;
}
function batchFields(batch,index,legend=null){
  return `<fieldset class="batch-fields" data-batch="${esc(batch.id)}"><legend>${esc(legend??`묶음 ${index+1}`)}</legend><div class="form-grid">${field('실제 생존가방 속 수량','quantity','number',batch.quantity,'required min="0" max="9999" step="1"')}<label class="field">표시기한 종류<select name="dateType">${options(datedTypes,datedTypes[batch.dateType]?batch.dateType:'other')}</select></label>${field('제품에 적힌 표시기한','markedUntil','date',batch.markedUntil,'min="2000-01-01" max="2099-12-31"')}<label class="confirm-check"><input name="noExpiry" type="checkbox" ${batch.dateType==='none'?'checked':''}> 날짜 없음</label>${field('넣은 날 (선택)','packedAt','date',batch.packedAt,dateRange)}${field('다음 점검일 (선택)','nextInspection','date',batch.nextInspection,'min="2000-01-01" max="2099-12-31"')}</div></fieldset>`;
}
function readBatches(){
  const existing=editBase.bag.items.find(i=>i.id===itemId);
  return [...$('editor-body').querySelectorAll('[data-batch]')].map(row=>{
    const get=name=>row.querySelector('[name="'+name+'"]')?.value;
    const previous=existing?.batches.find(b=>b.id===row.dataset.batch);
    const markedUntil=get('markedUntil')||null;
    return {...previous,id:row.dataset.batch,quantity:Number(get('quantity')),dateType:markedUntil?(get('dateType')||'other'):(row.querySelector('[name=noExpiry]')?.checked?'none':'unknown'),markedUntil,
      packedAt:get('packedAt')||(previous?.quantity===0 && Number(get('quantity'))>0?localToday():null),nextInspection:get('nextInspection')||null};
  });
}
function openEditor(nextMode,id=null,bag=null,base=record,seed=null,batchId=null){
  if(!base||busy)return;
  mode=nextMode;itemId=id;activeBatchId=batchId;editBase=base;replacement=bag;
  const item=base.bag.items.find(x=>x.id===id);
  if(['edit','take','refill','add-batch','delete','delete-batch'].includes(mode)&&!item)throw new Error('물품을 찾지 못했습니다.');
  $('editor-error').hidden=true;
  let title,body,submit='저장';
  if(mode==='preset'){
    presetId=id;presetToday=localToday();
    const preset=PRESETS.find(p=>p.id===id),rows=previewPreset(base.bag,id,presetToday);
    title=preset.name+' · 구성 미리보기';submit='이 구성으로 시작';
    body=`<p class="preset-dialog-lead">${preset.items.length}종 · 참고 ${preset.budget}kg</p><p id="preset-summary" role="status" aria-live="polite"></p><div class="preset-rows">${rows.map(r=>`<fieldset data-preset-row="${r.entry.id}" data-existing="${!!r.existing}" class="preset-item"><legend><label><input type="checkbox" name="include" checked> ${esc(r.entry.name)}</label> ${r.existing?'<span class="preset-existing-mark">기존 유지</span>':''}</legend><div class="preset-item-line">${field('목표 수량 ('+r.entry.unit+')','target','number',r.existing?.target??r.target,'required min="1" max="9999" step="1"')}<details class="preset-item-detail"><summary>${r.existing?'기존 기록 유지':`점검 ${esc(r.inspection)} · 수정`}</summary>${field('첫 점검 예정일 · 자동 제안, 수정 가능','inspection','date',r.existing?'':r.inspection,'required min="2000-01-01" max="2099-12-31"')}<p>${esc(r.entry.note)}</p><small>${r.existing?'기존 목표·재고·기한 유지':'제품 표시기한은 실제 제품에서 확인'}</small></details></div></fieldset>`).join('')}</div><label class="confirm-check packed-confirm"><input type="checkbox" name="packed"> 이 물품들을 실제로 모두 담았어요</label><details class="subtle-help"><summary>적용 전에 알아둘 점</summary><p>성인 1인 시작 예시입니다. 참고 무게는 실측 무게나 안전 기준이 아닙니다. 기본 적용은 목표 목록만 생성하며 실제 보유 수량은 0입니다. 위 확인을 선택하면 새 물품에만 실재고를 반영합니다.</p><p>첫 점검 예정일은 앱 관리 제안으로 제품 소비기한이 아닙니다. 실제 제품의 표시기한·보관조건은 따로 확인해야 합니다. 기존 물품의 모든 기록은 유지하며, 적용 직전 상태는 이전 저장 복원으로 되돌릴 수 있습니다.</p></details>`;
  }else if(mode==='flashlight-check'){
    title='우리 집 손전등, 어디에 두었나요?';submit='점검 기록 저장';
    body=flashlightFields(item?.flashlightCheck?.location,true);
  }else if(mode==='add'){
    title='내 물품 등록';submit='생존가방에 등록';itemId=seed?.catalogId?'catalog-'+seed.catalogId:newId();
    body=(seed?.note?'<p class="picker-note">'+esc(seed.note)+'</p>':'')+quickFields(seed);
  }else if(mode==='replace'){
    title=item.name+' · 교체했어요';submit='교체 기록';const batch=item.batches.find(b=>b.id===batchId && b.quantity>0);
    if(!batch)throw new Error('교체할 묶음을 찾지 못했어요.');
    body='<p class="form-help">이 묶음 '+batch.quantity+esc(unitLabel(item))+' 전체를 새 물품으로 교체해요. 새 제품에 적힌 날짜를 입력하세요.</p>'+expiryFields(Boolean(batch.markedUntil)||batch.dateType==='unknown');
  }else if(mode==='edit-batch'){
    const batch=item.batches.find(b=>b.id===batchId);
    title=item.name+' · 묶음 날짜';
    body=batchFields(batch,item.batches.indexOf(batch))+ `<button type="button" class="quiet-button" data-remove-current>이 묶음 삭제</button>`;
  }else if(mode==='edit'){
    const draft=item;
    title='물품 수정';submit='변경 저장';
    body=`<div class="form-grid">${field('물품 이름','name','text',draft.name,'required maxlength="80" autofocus')}<label class="field">분류<select name="category">${options(CATEGORIES,draft.category)}</select></label>${field('내 목표 수량','target','number',draft.target,'required min="1" max="9999" step="1"')}${field('단위','unit','text',draft.unit,'required maxlength="12"')}</div><p class="form-help">실제 생존가방 안을 확인하고 입력하세요. 아직 없는 물품은 생존가방 속 수량을 0으로 기록합니다. 같은 제품도 기한이 다르면 묶음을 나눕니다.${seed?' 추천 기본 수량은 예시일 뿐입니다. 충분한 생존 물자량이 아니므로 목표 수량을 직접 조정하세요.':''}</p><div id="batch-fields">${draft.batches.map((b,i)=>batchFields(b,i)).join('')}</div>`;
  }else if(mode==='refill'){
    title=item.name+' 채우기';submit='가방에 담기';
    const expectDate=expectsMarkedDate(item);
    body=field('담은 수량 ('+unitLabel(item)+')','quantity','number',Math.max(1,shortage(item)),'required min="1" max="9999" step="1"')+(expectDate?expiryFields(true):`<details id="refill-details"><summary>표시기한 입력 (선택)</summary><div class="form-grid">${expiryFields(false)}</div></details>`);
  }else if(mode==='take'){
    title=`${item.name} · 꺼냈어요`;submit='꺼낸 수량 반영';
    const choices=item.batches.map((b,i)=>[b,i]).filter(([b])=>b.quantity>0);
    body=`<label class="field">꺼낸 묶음<select name="batchId">${choices.map(([b,i])=>`<option value="${esc(b.id)}">묶음 ${i+1} · ${b.quantity}${esc(unitLabel(item))} · ${b.markedUntil??'기한 없음'}</option>`).join('')}</select></label>${field('실제로 꺼낸 수량','quantity','number',1,'required min="1" max="9999" step="1"')}<p class="form-help">선택한 묶음에서만 차감합니다. 부족 수량은 실제 보충 전까지 남습니다.</p>`;
  }else if(mode==='add-batch'){
    title=item.name+' · 새 묶음 추가';submit='묶음 저장';
    body=batchFields({...newBatch(1),dateType:expectsMarkedDate(item)?'unknown':'none',packedAt:localToday()},item.batches.length,'추가할 물품');
  }else if(mode==='delete-batch'){
    const index=item.batches.findIndex(batch=>batch.id===activeBatchId);
    if(index<0)throw new Error('삭제할 묶음 기록을 찾지 못했습니다.');
    const batch=item.batches[index];
    title=`${item.name} · 묶음 ${index+1} 삭제`;submit='확인하고 묶음 삭제';
    body=`<p><strong>묶음 ${index+1}</strong> · ${batch.quantity}${esc(unitLabel(item))} · ${batch.markedUntil?esc(DATE_TYPES[batch.dateType])+' '+batch.markedUntil:'표시기한 없음'}${batch.nextInspection?' · 점검 '+batch.nextInspection:''}</p><p>이 묶음의 수량·날짜 기록만 삭제합니다. 다른 묶음과 물품의 목표 수량은 유지됩니다. 실제 물품을 버리라는 뜻은 아닙니다. 삭제 전 기록은 '이전 저장 복원'으로 되돌릴 수 있습니다.</p><label class="confirm-check"><input name="confirm" type="checkbox" required>이 묶음 기록만 삭제하겠습니다.</label>`;
  }else if(mode==='clear'){
    title='가방을 비울까요?';submit='가방 비우기';
    body=`<p>먼저 백업하세요. 물품 <strong>${base.bag.items.length}종</strong>과 수량·날짜 기록을 모두 지워요. 바로 전 기록은 되돌릴 수 있어요.</p>`;
  }else if(mode==='delete'){
    title=`${item.name} · 기록 삭제`;submit='확인하고 삭제';
    body='<p>이 물품의 수량과 날짜 기록도 함께 지워요.</p>';
  }else if(mode==='restore'||mode==='undo'){
    title=mode==='restore'?'백업 파일 복원':'이전 저장 복원';submit='확인하고 전체 교체';
    body=`<p>현재 <strong>${base.bag.items.length}종</strong> → 복원할 생존가방 <strong>${bag.items.length}종</strong></p><p>생존가방 이름: <strong>${esc(bag.bagName)}</strong></p><p>현재 기록에 합치지 않고 전체 교체합니다. 적용 직전 기록 1개는 이 브라우저에 남깁니다. 중요한 기록은 먼저 파일로 백업하세요.</p><label class="confirm-check"><input name="confirm" type="checkbox" required>현재 생존가방을 위 기록으로 교체하겠습니다.</label>`;
  }else if(mode==='rename'){
    title='생존가방 이름';body=field('생존가방 이름','bagName','text',base.bag.bagName,'required maxlength="60"');
  }else if(mode==='settings'){
    title='생존가방 설정';
    body=`<div class="form-grid">${field('생존가방 이름','bagName','text',base.bag.bagName,'required maxlength="60"')}${field('기본 점검 주기 (개월)','inspectionMonths','number',base.bag.inspectionMonths??6,'required min="1" max="60"')}${field('표시기한 며칠 전부터 관리할까요?','rotationLeadDays','number',base.bag.rotationLeadDays,'required min="0" max="365" step="1"')}</div><p class="form-help">여유일은 사용자가 정하는 관리 시점입니다. 식품 안전기준이나 섭취 가능 기간이 아닙니다.</p>`;
  }else return;
  $('editor-title').textContent=title;$('editor-body').innerHTML=body;$('submit').textContent=submit;
  if(mode==='preset')updatePresetSummary();
  $('editor').showModal();
  if(mode==='edit-batch')$('editor-body').querySelector('[name=markedUntil]').focus();
}
function candidate(){
  const form=$('editor-form'), value=name=>form.elements.namedItem(name).value;
  const existing=editBase.bag.items.find(item=>item.id===itemId);
  const location=form.elements.storageLocation?.value.trim();
  const lightsUp=form.elements.lightsUp?.checked;
  const flashlightCheck={location,checkedAt:lightsUp?localToday():null};
  if(mode==='preset')return applyPreset(editBase.bag,presetId,[...$('editor-body').querySelectorAll('[data-preset-row]')].filter(row=>row.querySelector('[name="include"]').checked).map(row=>({catalogId:row.dataset.presetRow,target:Number(row.querySelector('[name="target"]').value),inspection:row.querySelector('[name="inspection"]').value||null})),{today:presetToday,packed:form.elements.namedItem('packed').checked});
  if(mode==='flashlight-check'){
    const item=existing??{id:'catalog-'+FLASHLIGHT_CATALOG_ID,...seedFor(flashlightEntry),orderedQuantity:0,batches:[]};
    return upsertItem(editBase.bag,{...item,flashlightCheck});
  }
  if(mode==='add'||mode==='edit'){
    return upsertItem(editBase.bag,{...existing,id:itemId,name:value('name').trim(),category:value('category'),target:Number(value('target')),unit:value('unit').trim(),
      orderedQuantity:existing?.orderedQuantity??0,batches:readBatches(),...(location||lightsUp?{flashlightCheck}:{})});
  }
  if(mode==='refill'){
    const markedUntil=value('markedUntil')||null;
    const batch={...newBatch(Number(value('quantity'))),packedAt:localToday(),markedUntil,dateType:markedUntil?'other':(form.elements.noExpiry.checked?'none':'unknown')};
    return stockChange(editBase.bag,itemId,'pack',{batch});
  }
  if(mode==='take')return stockChange(editBase.bag,itemId,'take',{quantity:Number(value('quantity')),batchId:value('batchId')});
  if(mode==='clear')return {...editBase.bag,items:[]};
  if(mode==='edit-batch'){
    const item=editBase.bag.items.find(i=>i.id===itemId);
    const batch=readBatches()[0];
    return upsertItem(editBase.bag,{...item,batches:item.batches.map(b=>b.id===activeBatchId?batch:b)});
  }
  if(mode==='add-batch'){
    const item=editBase.bag.items.find(i=>i.id===itemId);
    return upsertItem(editBase.bag,{...item,batches:[...item.batches,readBatches()[0]]});
  }
  if(mode==='replace'){
    const item=editBase.bag.items.find(i=>i.id===itemId);
    return upsertItem(editBase.bag,{...item,batches:item.batches.map(b=>b.id===activeBatchId?{...replaceBatch(b,localToday(),value('markedUntil')||null),...(!value('markedUntil')?{dateType:form.elements.noExpiry.checked?'none':'unknown'}:{})}:b)});
  }
  if(mode==='delete-batch')return removeBatch(editBase.bag,itemId,activeBatchId);
  if(mode==='delete')return removeItem(editBase.bag,itemId);
  if(mode==='restore'||mode==='undo')return validateBag(replacement);
  if(mode==='rename')return validateBag({...editBase.bag,bagName:value('bagName').trim()});
  if(mode==='settings')return validateBag({...editBase.bag,bagName:value('bagName').trim(),inspectionMonths:Number(value('inspectionMonths')),rotationLeadDays:Number(value('rotationLeadDays'))});
  throw new Error('저장할 작업이 없습니다.');
}
$('editor-form').addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!$('editor-form').reportValidity())return;
  busy=true;readiness();$('editor-error').hidden=true;message('기기에 저장 중입니다. 창을 닫지 마세요.');
  try{
    const next=candidate();record=await saveBag(next,editBase.revision);
    if(editBase.revision===0&&record.revision>0)document.dispatchEvent(new Event('bag-first-save'));
    if(mode==='flashlight-check'){
      editor.close();
      const savedId=itemId??'catalog-'+FLASHLIGHT_CATALOG_ID;
      focusNotificationItem(savedId);
      openItemDetail(savedId);
      message('손전등 점검 기록을 저장했어요.');
      return;
    }
    const copy=mode==='preset'?'목록을 만들었어요. 실제로 담은 물품은 ＋ 넣기를 누르세요.':mode==='add'?'물품을 담았어요.':mode==='clear'?'가방을 비웠어요.':'변경 내용을 기록했어요.';
    if(mode==='add' && sheet.open){
      const entry=CATALOG.find(e=>e.id===history.state?.bagPicker?.entry);
      const item=record.bag.items.find(i=>i.id===itemId);
      editor.close();draw();message(copy);
      if(entry && item){
        $('added-article').innerHTML=itemArticles[entry.id] && item.batches.some(b=>b.quantity>0)
          ? articleLink(itemArticles[entry.id],esc(item.name)+' 담았어요 · '+esc(itemArticles[entry.id][1])+' 읽어보기 ›'):'';
        pendingFocus=entry.id;
      }
      if(history.state?.bagPicker?.entry)closePickerLayer();return;
    }
    $('editor').close();
    if($('item-detail').open && mode!=='delete'){draw();message(copy);return;}
    $('item-detail').close();filter='all';showScreen(mode==='clear'?'bag':['replace','refill'].includes(mode)?screen:'inventory');draw();message(record.revision===editBase.revision?'변경 사항이 없어 기존 기록을 유지했습니다.':copy);
  }catch(error){$('editor-error').hidden=false;$('editor-error').textContent=error.message;message('저장하지 못했습니다. 기존 기록을 유지했습니다. '+error.message,true);}
  finally{busy=false;readiness();document.querySelectorAll('[data-empty]').forEach(el=>{el.disabled=true;});}
});
$('cancel').addEventListener('click',()=>{if(busy)return;if(sheet.open)closePickerLayer();else editor.close();});
$('editor-body').addEventListener('change',()=>{if(mode==='preset')updatePresetSummary();});
$('editor-body').addEventListener('input',event=>{
  const f=$('editor-form').elements, input=event.target;
  const part=input.closest('[data-batch]')||$('editor-body');
  if(input.name==='markedUntil' && input.value && part.querySelector('[name=noExpiry]'))part.querySelector('[name=noExpiry]').checked=false;
  if(input.name==='noExpiry' && input.checked)part.querySelector('[name=markedUntil]').value='';
  if(mode!=='add')return;
  if(input.name==='name' && $('selected-name'))$('selected-name').textContent=input.value;
  if(input.name==='unit' || input.name==='unitChoice')$('step-unit').textContent=input.value==='직접'?'':input.value;
  if(input.name==='unitChoice'){
    const custom=input.value==='직접';$('custom-unit').hidden=!custom;
    f.unit.value=custom?'':input.value;
    if(custom)f.unit.focus();
  }
  if(input.name==='target'||input.name==='category')input.dataset.manual='true';
  if(input.name==='quantity'&&!f.target.dataset.manual)f.target.value=Math.max(1,Number(input.value));
  if(input.name==='name'&&!f.category.dataset.manual){
    const entry=CATALOG.find(e=>input.value.includes(e.name));
    if(entry)f.category.value=entry.category;else if(!$('selected-name'))f.category.value='other';
  }
});
$('editor').addEventListener('cancel',event=>{if(busy||sheet.open){event.preventDefault();if(!busy)closePickerLayer();}});
window.addEventListener('beforeunload',event=>{if(busy){event.preventDefault();event.returnValue='';}});
async function download(content,name,mime='application/json'){
  if(globalThis.BagAndroidFileExport){await globalThis.BagAndroidFileExport(content,name);return;}
  const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function refresh(){
  if(busy)return;
  record=null;readiness();message('가방을 여는 중…');
  try{const loaded=await readBag();record=loaded;$('load-error').hidden=true;draw();message('');}
  catch(error){$('load-error').hidden=false;['needs-count','soon-count'].forEach(id=>{$(id).textContent='—';});message('기록을 읽지 못했습니다. '+error.message,true);}
  $('panel-bag').setAttribute('aria-busy','false');
  readiness();document.querySelectorAll('[data-empty]').forEach(el=>{el.disabled=true;});
}
let detailId=null;
function renderDetail(){
  const item=record.bag.items.find(i=>i.id===detailId);
  if(!item){$('item-detail').close();return;}
  const status=inspectionOverview(record.bag,localToday()).rows.find(row=>row.item.id===detailId).status;
  $('item-detail').innerHTML=itemDetails(item,status,record.bag);
  readiness();
}
function openItemDetail(id){
  detailId=id;renderDetail();
  if(!$('item-detail').open)$('item-detail').showModal();
}
function openSetting(key){
  $('settings-list').hidden=!!key;$('settings-back').hidden=!key;
  document.querySelectorAll('[data-setting-page]').forEach(e=>e.hidden=e.dataset.settingPage!==key);
  if(key)$('settings-back').focus();else $('settings-heading').scrollIntoView({block:'start'});
}
document.addEventListener('click',async event=>{
  const link=event.target.closest('[data-detail],[data-edit-date]');
  if(link && !busy){
    event.preventDefault();openItemDetail(link.dataset.detail||link.dataset.item);
    if(link.dataset.editDate)openEditor('edit-batch',detailId,null,record,null,link.dataset.editDate);
    return;
  }
  const button=event.target.closest('button');if(!button||button.disabled||busy)return;
  try{
    if(button.hasAttribute('data-close-dialog')){button.closest('dialog').close();return;}
    if(button.hasAttribute('data-remove-current')){editor.close();openEditor('delete-batch',itemId,null,editBase,null,activeBatchId);return;}
    if(button.dataset.command==='calendar'){await download(inspectionCalendar(),'생존가방-점검.ics','text/calendar');return;}
    if(button.dataset.command==='rename'){openEditor('rename');return;}
    if(button.dataset.setting || button.id==='settings-back'){openSetting(button.dataset.setting);return;}
    if(button.dataset.step){
      const quantity=$('editor-form').elements.quantity;
      if(button.dataset.step==='1')quantity.stepUp();else quantity.stepDown();
      quantity.dispatchEvent(new Event('input',{bubbles:true}));return;
    }
    if(button.dataset.command==='choose-item'){
      const grid=$('inventory-categories');grid.hidden=!grid.hidden;button.setAttribute('aria-expanded',String(!grid.hidden));
      if(!grid.hidden)grid.querySelector('button').focus();return;
    }
    if(button.dataset.nav){showScreen(button.dataset.nav);return;}
    if(button.id==='reload'||button.dataset.command==='refresh'){await refresh();if(record)message('최신 기록 · 버전 '+record.revision);return;}
    if(button.id==='raw-export'){
      const raw=await readRawRecord();if(raw===undefined)throw new Error('내보낼 저장 원본이 없습니다.');
      await download(JSON.stringify(raw,null,2),'bag-side-01-storage-original.json');message('저장 원본의 다운로드를 요청했습니다. 일반 백업 형식이 아니며 복구 검토용입니다.');return;
    }
    if(button.dataset.command==='more'){showScreen('settings');return;}
    if(!record)return;
    if(button.dataset.preset){$('preset-panel').close();openEditor('preset',button.dataset.preset);return;}
    if(button.dataset.command==='presets'){$('preset-panel').showModal();return;}
    if(button.id==='sheet-close'){closePickerLayer();return;}
    if(button.dataset.guideGroup){
      catalogGroup=button.dataset.guideGroup;pickerTrigger={grid:button.parentElement.id,group:catalogGroup};
      history.pushState({bagPicker:{group:catalogGroup}},'');syncPicker();return;
    }
    if(button.id==='family-less'||button.id==='family-more'){familyCount=Math.max(1,Math.min(8,familyCount+(button.id==='family-more'?1:-1)));draw();return;}
    if(button.dataset.mode==='pack'||button.dataset.mode==='take'){
      const base=record,item=base.bag.items.find(i=>i.id===button.dataset.item);
      const taking=button.dataset.mode==='take', batches=item.batches.filter(b=>b.quantity>0);
      if(!taking && batches.length>1){openEditor('refill',item.id);return;}
      if(taking && batches.length>1){openEditor('take',item.id);return;}
      const next=taking?stockChange(base.bag,item.id,'take',{quantity:1,batchId:batches[0]?.id})
        :stockChange(base.bag,item.id,'pack',{batch:batches.length===1
          ? {...batches[0],id:newId(),quantity:1}
          : {...newBatch(1),packedAt:localToday(),dateType:expectsMarkedDate(item)?'unknown':'none'}});
      busy=true;readiness();
      try{
        record=await saveBag(next,base.revision);draw();
        message(item.name+' 1'+item.unit+(taking?' 뺐어요.':' 넣었어요.'));
      }finally{busy=false;readiness();}
      const card=$('item-'+item.id),again=card?.querySelector('[data-mode="'+button.dataset.mode+'"]');
      (again&&!again.disabled?again:card)?.focus({preventScroll:true});
      return;
    }
    if(button.dataset.mode==='check'){
      const base=record,item=base.bag.items.find(i=>i.id===button.dataset.item);
      const batch=item?.batches.find(b=>b.id===button.dataset.batchId);
      if(!batch?.quantity)return;
      busy=true;readiness();
      try{
        const next=upsertItem(base.bag,{...item,batches:item.batches.map(b=>b.id===batch.id?checkBatch(b,localToday()):b)});
        record=await saveBag(next,base.revision);draw();message(item.name+' 확인을 기록했어요.');
      }finally{busy=false;readiness();}
      return;
    }
    if(button.dataset.guideAdd){
      const entry=CATALOG.find(x=>x.id===button.dataset.guideAdd);
      if(!entry)return;
      $('added-article').replaceChildren();
      const {item}=entryStatus(entry,record.bag);
      if(item){pendingFocus='item:'+item.id;closePickerLayer();return;}
      pendingFocus=entry.id;
      history.pushState({bagPicker:{group:catalogGroup,entry:entry.id}},'');
      openCatalogEditor(entry);return;
    }
    if(button.dataset.filter){filter=button.dataset.filter;showScreen('inventory');draw();return;}
    if(button.dataset.focus){filter='all';showScreen('inventory');draw();const target=$('item-'+button.dataset.focus);target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});return;}
    if(button.dataset.mode){openEditor(button.dataset.mode,button.dataset.item,null,record,null,button.dataset.batchId??null);return;}
    if(button.dataset.command==='add'){openEditor('add');return;}
    if(button.dataset.command==='settings'){openEditor('settings');return;}
    if(button.dataset.command==='backup'){showScreen('settings');openSetting('backup');$('backup-panel').open=true;$('backup-panel').scrollIntoView({block:'start'});$('backup-panel').querySelector('summary')?.focus({preventScroll:true});return;}
    if(button.id==='export'){
      const latest=await readBag();await download(backupText(latest.bag),`bag-side-01-${localToday()}.json`);record=latest;draw();message(globalThis.BagAndroidFileExport?'백업 파일을 선택한 위치에 저장했습니다.':'백업 파일 다운로드를 요청했습니다. 다운로드 폴더에 파일이 저장됐는지 확인하세요.');return;
    }
    if(button.id==='undo'){
      const base=record,previous=await readPreviousBag();if(!previous)throw new Error('되돌릴 이전 저장 기록이 없습니다.');openEditor('undo',null,previous.bag,base);
    }
  }catch(error){if($('editor').open){$('editor-error').textContent=error.message;$('editor-error').hidden=false;}else message(error.message,true);}
});
$('import').addEventListener('change',async event=>{
  const file=event.target.files?.[0],base=record;event.target.value='';if(!file||busy||!base)return;
  try{if(file.size>MAX_BACKUP_BYTES)throw new Error('백업 파일은 1MB 이하여야 합니다.');const bag=parseBackup(await file.text());openEditor('restore',null,bag,base);}
  catch(error){message('복원하지 않았습니다. '+error.message,true);}
});
document.querySelector('.bag-tabs').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  const tabs=[...document.querySelectorAll('[data-nav]')],index=tabs.findIndex(x=>x.dataset.nav===screen);
  const next=event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowRight'?1:-1)+3)%3;
  event.preventDefault();showScreen(tabs[next].dataset.nav);tabs[next].focus();
});
function focusNotificationItem(itemId){
  if(!record||!record.bag.items.some(item=>item.id===itemId))return;
  filter='all';showScreen('inventory');draw();
  const target=$('item-'+itemId);target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});
}
document.addEventListener('bag-open-item',event=>focusNotificationItem(event.detail?.itemId));
if(globalThis.BagAndroidFileExport)document.querySelector('.site-home').href='https://barodaebi.pages.dev/';
$('inventory-categories').innerHTML=categoryTiles();
await refresh();
focusNotificationItem(new URLSearchParams(location.search).get('item'));
// Landing selects a preview only. URL parameters never save or add inventory.
const launch=new URLSearchParams(location.search),requestedPreset=launch.get('preset'),requestedCatalog=launch.get('add')??launch.get('catalog');
if(record&&PRESETS.some(p=>p.id===requestedPreset)){
  showScreen('bag');
  $('preset-panel').showModal();
  openEditor('preset',requestedPreset);
}else if(record&&CATALOG.some(e=>e.id===requestedCatalog)){
  const entry=CATALOG.find(e=>e.id===requestedCatalog),status=entryStatus(entry,record.bag);
  if(status.registered)focusNotificationItem(status.item.id);
  else openCatalogEditor(entry);
}else if(record&&launch.get('check')==='flashlight'){
  const {item}=entryStatus(flashlightEntry,record.bag);
  if(item){focusNotificationItem(item.id);openItemDetail(item.id);}
  if(!item?.flashlightCheck)openEditor('flashlight-check',item?.id);
}
if(record && history.state?.bagPicker)syncPicker();
registerBagPwa(()=>busy).catch(()=>{$('pwa-status').textContent='오프라인 준비 실패 · 온라인 기록은 사용할 수 있습니다.';});
