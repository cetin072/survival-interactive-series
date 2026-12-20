import test from 'node:test';
import assert from 'node:assert/strict';
import {collect} from './collect.mjs';

const site={id:'barodaebi',repo:'survival-interactive-series',home:'https://barodaebi.pages.dev/'};
const pr={number:7,draft:false,state:'open',base:{ref:'main'},user:{login:'cetin072'},
  head:{sha:'a'.repeat(40),ref:'knowledge-drafts',repo:{full_name:'cetin072/'+site.repo}},
  title:'private',changed_files:2};
const files=[{status:'added',filename:'knowledge/item-briefs/guide-40.json'},
  {status:'modified',filename:'knowledge/item-briefs/guide-41.json'}];
const json=value=>({encoding:'base64',content:Buffer.from(JSON.stringify(value)).toString('base64')});
function check({open=pr,current=pr,changes=files,markup,queue=[]}={}) {
  return collect(site,{now:new Date('2026-12-20T05:00Z'),github:async path=>{
    const route=path.slice(('/repos/cetin072/'+site.repo+'/').length);
    if (route.startsWith('actions/')) return {workflow_runs:[]};
    if (route.startsWith('contents/archive/')) return json([{date:'2026-12-18',links:[['/knowledge/old/','old']]}]);
    if (route.startsWith('contents/tools?')) return [{name:'scheduled-guides',sha:'x'}];
    if (route.startsWith('git/trees/')) return {tree:queue};
    if (route.startsWith('tools/') || route.startsWith('contents/tools/')) return json({slug:'guide',title:'reserved'});
    if (route.startsWith('pulls?')) return [open];
    if (route.startsWith('pulls/7/files?')) return changes;
    if (route==='pulls/7') return current;
    throw Error('unexpected');
  },get:async url=>{
    if (url===site.home+'rss.xml') return '<item><link>'+site.home+'knowledge/bag/new/</link><title>live</title><pubDate>Sat, 19 Dec 2026 15:00:00 GMT</pubDate></item>';
    return markup??'<link rel="canonical" href="'+url+'">';
  }});
}
test('live item KST date, no scheduled stock or private title for a review',async()=>{
  const r=await check();
  assert.equal(r.latest.at,'2026-12-20');
  assert.equal(r.latest.title,'live');
  assert.equal(r.stock,0);
  assert.equal(r.next,null);
  assert.equal(r.publication.detail,'물품 원고 1편 승인 대기 · 자동 발행 예약 없음');
  assert.ok(!JSON.stringify(r).includes('private'));
});
test('draft, fork and unrelated edits are excluded',async()=>{
  for(const open of [{...pr,draft:true},{...pr,head:{...pr.head,repo:{full_name:'fork'}}},{...pr,base:{ref:'other'}}])
    assert.equal((await check({open})).publication.status,'예약 없음');
  assert.equal((await check({changes:[files[1],files[1]]})).publication.status,'예약 없음');
});
test('changed commit, closed PR or partial listing cannot claim review',async()=>{
  for(const current of [{...pr,state:'closed'},{...pr,changed_files:110},{...pr,head:{...pr.head,sha:'b'.repeat(40)}}])
    assert.equal((await check({current})).publication.status,'확인 실패');
});
test('invalid public page is not a verified release',async()=>{
  assert.equal((await check({markup:'<meta name="robots" content="noindex">'})).latest,null);
});
test('scheduled articles still take precedence',async()=>{
  const r=await check({queue:[{path:'2026-12-22/guide/guide.json',type:'blob'}]});
  assert.equal(r.stock,1);
  assert.equal(r.publication.status,'예약');
});
