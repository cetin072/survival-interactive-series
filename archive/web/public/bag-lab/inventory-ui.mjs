import {currentQuantity, shortage, localToday} from './logic.mjs';
import {CATALOG, expectsMarkedDate, isFlashlight} from './catalog.mjs';
import {batchStatus} from './inspection.mjs';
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
export function itemIcon(category) {
  const icon={water:'water', food:'food', medicine:'medicine', equipment:'box'}[category] || 'bag';
  return `<svg class="ui-icon item-icon" aria-hidden="true"><use href="#ic-${icon}"></use></svg>`;
}
export function taskRow({item,status}) {
  return `<article class="task-row"><h3><button type="button" class="task-name" data-focus="${esc(item.id)}">${esc(item.name)} · ${status.batch.quantity}${esc(unitLabel(item))}</button></h3>${statusText(status)}${replacementLink(item,status)}${checks(item,status)}</article>`;
}
// Old backups keep their original unit. Translate only catalog entries known to have changed.
export function unitLabel(item) {
  return item.unit === '묶음' && CATALOG.some(e=>e.unit==='세트' && (item.id==='catalog-'+e.id || item.name===e.name)) ? '세트' : item.unit;
}
function hint(item) {
  const batch=item.batches.find(b=>b.dateType==='unknown');
  if(!batch || !expectsMarkedDate(item))return '';
  return `<p class="expiry-hint">표시기한을 적어두면 교체할 때 알려드려요 <a href="#item-${esc(item.id)}" data-edit-date="${esc(batch.id)}" data-item="${esc(item.id)}">기한 입력</a></p>`;
}
export function itemCard({item,status}) {
  const gap=shortage(item);
  const note=status?.message ?? (gap ? `${gap}${unitLabel(item)} 보충이 필요해요.` : '점검 날짜를 입력해 주세요.');
  return `<article class="personal-item" id="item-${esc(item.id)}" tabindex="-1"><a class="item-open" href="#item-${esc(item.id)}" data-detail="${esc(item.id)}">${itemIcon(item.category)}<div><h3>${esc(item.name)}</h3><small>${esc(note)}</small></div><strong>${currentQuantity(item)}${esc(unitLabel(item))}</strong><span aria-hidden="true">›</span></a>
    ${status?.rank<=3 ? action(item,'check','확인했어요',status.batch):''}${hint(item)}</article>`;
}
export function itemDetails(item,status,bag,today=localToday()) {
  const unit=esc(unitLabel(item)),total=currentQuantity(item);
  const guide=articleForItem(item);
  const batches=item.batches.map((b,i)=>{
    const next=batchStatus(b,bag,today).due;
    return action(item,'edit-batch',`묶음 ${i+1} · ${b.quantity}${unit} · 넣은 날 ${esc(b.packedAt??'미기록')} · 표시기한 ${esc(b.markedUntil??(b.dateType==='unknown'?'아직 모름':'없음'))} · 다음 확인 ${esc(next??'미정')} ›`,b);
  }).join('');
  return `<header class="sheet-header"><h2 id="detail-title">${esc(item.name)}</h2><button type="button" class="quiet-button" data-close-dialog>닫기</button></header>
    ${isFlashlight(item)?`<section class="flashlight-check">
      <h3>우리 집 손전등 점검</h3>
      ${item.flashlightCheck?`<p><strong>보관 위치</strong> ${esc(item.flashlightCheck.location)}</p>
      <p class="item-sub">${item.flashlightCheck.checkedAt?`직접 켜 봄 · ${esc(item.flashlightCheck.checkedAt)}`:'점등 미확인'}</p>`:''}
      ${action(item,'flashlight-check',item.flashlightCheck?'점검 기록 수정':'손전등 점검 기록하기')}
    </section>`:''}
    ${status?statusText(status)+checks(item,status):'<p>아직 담은 물품이 없어요.</p>'}${hint(item)}
    <div class="detail-step">${action(item,'take','−',null,!total)}<output aria-label="현재 수량">${total}${unit}</output>${action(item,'pack','＋')}</div>
    <h3>묶음별 날짜</h3><div class="batch-list">${batches}</div>
    ${guide?articleLink(guide,esc(guide[1])+' ›','data-owned-knowledge="'+esc(item.id)+'"'):''}
    <div class="detail-secondary">${action(item,'edit','이름·목표 수정')}${action(item,'add-batch','기한 다른 묶음 추가')}${action(item,'delete','이 물품 삭제')}</div>`;
}
