// Only user-approved published item pages. Generated pages/queue must match exactly.
import {CATALOG} from './catalog.mjs';
import {itemArticles} from './item-articles.mjs';
export const PUBLISHED_ITEMS=Object.freeze(Object.fromEntries(Object.entries(itemArticles).map(([id,[url]])=>[id,url])));
export const knowledgeFor=entry=>entry.articleUrl;
// V1 stock has no new catalogId field: recognize stable catalog-* ID or matching Korean name.
export function articleForItem(item){
  if(!item||typeof item.name!=='string'||typeof item.id!=='string')return null;
  const normalized=item.name.normalize('NFC').trim().toLowerCase();
  const entry=CATALOG.find(e=>item.id==='catalog-'+e.id||e.name.normalize('NFC').toLowerCase()===normalized);
  return entry?itemArticles[entry.id]??null:null;
}

export const publishedKnowledgeForItem=item=>articleForItem(item)?.[0]??null;
