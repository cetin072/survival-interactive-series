import {currentQuantity, shortage, dayDifference, localToday} from './logic.mjs';
import {DATE_TYPES} from './personal.mjs';
import {inspectionDate} from './inspection.mjs';
import {publishedKnowledgeForItem} from './knowledge-links.mjs';

export const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeHtml;
function action(item,mode,label,batch=null,disabled=false) {
  return `<button type="button" class="quiet-button" data-mode="${mode}" data-item="${esc(item.id)}" ${batch?'data-batch-id="'+esc(batch.id)+'"':''} data-ready ${disabled?'data-empty disabled':''}>${label}</button>`;
}
function statusText(status) {
  if (!status) return '<p class="item-sub">실물 묶음이 없습니다.</p>';
  return `<p class="status-message rank-${status.rank}">${esc(status.message)}</p>${status.secondary?`<p class="item-sub">${esc(status.secondary)}</p>`:''}`;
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
  return `<article class="refill-row">${itemIcon(item.category)}<div><strong>${esc(item.name)}</strong><span><b>${shortage(item)}${esc(item.unit)}</b> 부족</span></div>${action(item,'refill','채우기')}</article>`;
}
export function taskRow({item,status}) {
  return `<article class="task-row"><h3><button type="button" class="task-name" data-focus="${esc(item.id)}">${esc(item.name)} · ${status.batch.quantity}${esc(item.unit)}</button></h3>${statusText(status)}${checks(item,status)}${calendarAction(item,status.batch)}</article>`;
}
export function itemCard({item,status},bag,today=localToday()) {
  const gap=shortage(item), total=currentQuantity(item);
  const batches=item.batches.map((b,i)=>{
    const draft=b.id.startsWith('draft-')&&!b.quantity;
    const next=inspectionDate(b,bag);
    const age=b.packedAt ? dayDifference(today,b.packedAt) : null;
    const elapsed=age>0 ? ' · '+age+'일 전' : '';
    return `<div class="batch-row"><strong>${draft?'준비 초안':'묶음 '+(i+1)} · ${b.quantity}${esc(item.unit)}</strong><span>${b.packedAt?'넣은 날 '+b.packedAt+elapsed:'넣은 날 미기록'}</span><span>${b.markedUntil?esc(DATE_TYPES[b.dateType])+' '+b.markedUntil:'표시기한 없음'}</span><span class="${draft?'draft-note':''}">${draft?'첫 점검 예정일: ':'다음 점검 '}${next??'미기록'}</span>${b.lastCheckedAt?'<span>마지막 확인 '+b.lastCheckedAt+'</span>':''}${b.quantity?calendarAction(item,b):''}</div>`;
  }).join('');
  const guide=publishedKnowledgeForItem(item);
  const menu=[
    action(item,'add-batch','기한 다른 묶음 추가'),action(item,'take','꺼냈어요',null,!total),
    action(item,'order','주문했어요'),item.orderedQuantity?action(item,'put','주문한 것 넣었어요'):'',
    action(item,'edit','수정'),action(item,'delete','삭제'),
    ...item.batches.map((b,i)=>action(item,'delete-batch',`묶음 ${i+1} 기록 삭제`,b))
  ].join('');
  return `<article class="item personal-item" id="item-${esc(item.id)}" tabindex="-1"><div class="item-head"><h3>${itemIcon(item.category)} ${esc(item.name)}</h3><strong>${total} / ${item.target}${esc(item.unit)}</strong></div>
    ${gap?`<span class="item-tag short">보충 ${gap}${esc(item.unit)}</span>`:''}
    ${item.orderedQuantity?`<p class="item-sub">주문 ${item.orderedQuantity}${esc(item.unit)} (재고 제외)</p>`:''}
    ${!total && ['water','food','medicine'].includes(item.category)?'<p class="expiry-warning">제품 기한 확인 필요 · 실제로 넣은 뒤 표시기한을 기록하세요.</p>':''}
    ${statusText(status)}${checks(item,status)}
    <details class="batch-list"><summary>묶음 ${item.batches.length}개 · 날짜·수량 확인</summary>${batches}</details>
    <details class="item-menu"><summary>⋯ 더보기</summary><div class="actions">${menu}</div></details>
    ${guide?`<a class="item-knowledge-link" data-owned-knowledge="${esc(item.id)}" href="${esc(guide)}" target="_blank" rel="noopener noreferrer">왜 필요한지 자세히 알아보기</a>`:''}</article>`;
}
