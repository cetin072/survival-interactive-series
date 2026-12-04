import {CATALOG,GROUPS,entryStatus} from './catalog.mjs';
import {groupIcons,icon} from './picker-icons.mjs';
import {escapeHtml as esc,unitLabel} from './inventory-ui.mjs';

const groups=['food',...GROUPS.map(g=>g.id).filter(id=>id!=='food')].map(id=>GROUPS.find(g=>g.id===id));
export function categoryTiles(){
  return groups.map(group=>{
    const basic=CATALOG.filter(e=>e.group===group.id && e.basic);
    return `<button type="button" data-guide-group="${group.id}" data-ready disabled>${icon(groupIcons[group.id])}<strong>${group.label}</strong><small><span data-packed="${group.id}">—</span>/${basic.length} 담음</small></button>`;
  }).join('')+`<button type="button" data-command="add" data-ready disabled>${icon('plus')}<strong>직접 입력</strong></button>`;
}
export function itemTiles(group,bag){
  return CATALOG.filter(e=>e.group===group).sort((a,b)=>b.basic-a.basic).map(entry=>{
    const {item,quantity}=entryStatus(entry,bag);
    const badge=quantity>0?'✓ 담음 · '+quantity+esc(unitLabel(item)):item?'목록에 있음 · 0'+esc(unitLabel(item)):'';
    return `<button type="button" class="picker-item" data-guide-add="${entry.id}" data-ready>${icon(entry.icon)}<strong>${esc(entry.name)}</strong><small>${entry.basic?'기본':'선택'}</small>${badge?`<span class="packed-tag">${badge}</span>`:''}</button>`;
  }).join('');
}
