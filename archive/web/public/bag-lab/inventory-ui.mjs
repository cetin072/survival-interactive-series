import {currentQuantity, shortage, dayDifference, localToday} from './logic.mjs';
import {DATE_TYPES} from './personal.mjs';
import {inspectionDate} from './inspection.mjs';
import {articleForItem} from './knowledge-links.mjs';

export const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeHtml;
function action(item,mode,label,batch=null,disabled=false) {
  return `<button type="button" class="quiet-button" data-mode="${mode}" data-item="${esc(item.id)}" ${batch?'data-batch-id="'+esc(batch.id)+'"':''} data-ready ${disabled?'data-empty disabled':''}>${label}</button>`;
}
function statusText(status) {
  if (!status) return '';
  return `<p class="status-message rank-${status.rank}">${esc(status.message)}</p>${status.secondary?`<p class="item-sub">${esc(status.secondary)}</p>`:''}`;
}
export function articleLink(article,label,attrs=''){
  if(!article)return '';
  const origin=globalThis.BagAndroidFileExport?'https://barodaebi.pages.dev':'';
  return `<a class="item-knowledge-link" ${attrs} href="${origin}${esc(article[0])}?from=bag">${label}</a>`;
}
function replacementLink(item,status){
  return status?.rank<=3?articleLink(articleForItem(item),'교체 전에 읽어보기 ›'):'';
}
function checks(item,status) {
  const batch=status?.batch;
  return '<div class="actions check-actions">'+action(item,'check','확인했어요',batch,!batch)+action(item,'replace','교체했어요',batch,!batch)+'</div>';
}
export function calendarAction(item, batch) {
  if (!batch || globalThis.BagAndroidNotificationDriver) return '';
  return action(item,'calendar','캘린더에 점검 추가',batch);
}
export function itemIcon(category) {
  const icon={water:'water', food:'food', medicine:'medicine', equipment:'box'}[category] || 'bag';
  return `<svg class="ui-icon item-icon" aria-hidden="true"><use href="#ic-${icon}"></use></svg>`;
}
export function refillRow(item) {
  return `<article class="refill-row">${itemIcon(item.category)}<div><button type="button" class="task-name" data-focus="${esc(item.id)}"><strong>${esc(item.name)}</strong></button><span><b>${shortage(item)}${esc(item.unit)}</b> 부족</span></div>${action(item,'refill','채우기')}</article>`;
}
export function taskRow({item,status}) {
  return `<article class="task-row"><h3><button type="button" class="task-name" data-focus="${esc(item.id)}">${esc(item.name)} · ${status.batch.quantity}${esc(item.unit)}</button></h3>${statusText(status)}${replacementLink(item,status)}${checks(item,status)}${calendarAction(item,status.batch)}</article>`;
}
export function itemCard({item,status},bag,today=localToday()) {
  const gap=shortage(item), total=currentQuantity(item);
  const batches=item.batches.map((b,i)=>{
    const draft=b.id.startsWith('draft-')&&!b.quantity;
    const next=inspectionDate(b,bag);
    const age=b.packedAt ? dayDifference(today,b.packedAt) : null;
    const elapsed=age>0 ? ' · '+age+'일 전' : '';
    return `<div class="batch-row"><strong>${draft?'준비 초안':'묶음 '+(i+1)} · ${b.quantity}${esc(item.unit)}</strong><span>${b.packedAt?'넣은 날 '+b.packedAt+elapsed:'넣은 날 미기록'}</span><span>${b.markedUntil?esc(DATE_TYPES[b.dateType])+' '+b.markedUntil:'표시기한 없음'}</span><span class="${draft?'draft-note':''}">${draft?'첫 점검 예정일: ':'점검 기준일 '}${next??'미기록'}</span>${b.lastCheckedAt?'<span>마지막 확인 '+b.lastCheckedAt+'</span>':''}${b.quantity?calendarAction(item,b):''}</div>`;
  }).join('');
  const guide=articleForItem(item);
  const unit=esc(item.unit);
  return `<article class="item personal-item" id="item-${esc(item.id)}" tabindex="-1"><div class="item-head"><h3>${itemIcon(item.category)} ${esc(item.name)}</h3><strong aria-label="담은 수량 / 목표 수량">${total} / ${item.target}${unit}</strong></div>
    <span class="item-tag ${gap?'short':''}">${gap?`${gap}${unit} 부족`:'준비 완료'}</span>
    <div class="stock-actions">${action(item,'pack','＋ 넣기')}${action(item,'take','− 빼기',null,!total)}${action(item,'delete','삭제')}</div>
    ${status && status.rank<5?statusText(status):''}
    ${replacementLink(item,status)}
    ${guide?articleLink(guide,esc(guide[1])+' ›','data-owned-knowledge="'+esc(item.id)+'"'):''}
    <details class="item-menu"><summary>수량·날짜 관리</summary><div class="actions">${action(item,'refill','여러 개 넣기')}${action(item,'add-batch','새 묶음 추가')}${action(item,'edit','수정')}</div>
    ${status?checks(item,status):''}
    ${!total && ['water','food','medicine'].includes(item.category)?'<p class="expiry-warning">제품 기한 확인 필요</p>':''}
    <div class="batch-list">${batches}</div>
    ${item.batches.map((b,i)=>action(item,'delete-batch',`묶음 ${i+1} 기록 삭제`,b)).join('')}
    </details></article>`;
}
