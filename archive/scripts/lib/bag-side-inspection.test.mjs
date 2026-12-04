import test from 'node:test';
import assert from 'node:assert/strict';
import {batchStatus, checkBatch, replaceBatch, itemStatus, nextCheckSummary} from '../../web/public/bag-lab/inspection.mjs';
const today='2026-12-04', bag={rotationLeadDays:90};
const water={quantity:2, dateType:'consumption', markedUntil:'2027-01-15'};
const status=(batch, day=today)=>batchStatus(batch,bag,day);
test('생수는 점검일 48일 경과, 표시기한은 42일 남음',()=>{
  assert.equal(status(water).rank,2);
  assert.equal(status(water).message,'점검일이 48일 지났어요.');
  assert.equal(status(water).secondary,'제품 표시기한은 42일 남았어요.');
});
test('손전등은 넣은 날에서 달력 기준 6개월 뒤 점검',()=>{
  const light=status({packedAt:'2026-05-01'});
  assert.equal(light.inspection,'2026-11-01'); assert.equal(light.message,'점검일이 33일 지났어요.');
});
test('표시기한 경과는 확인 후에도 최우선',()=>{
  const expired={...water,markedUntil:'2026-11-30'};
  assert.equal(status(expired).rank,1); assert.equal(status(checkBatch(expired,today)).rank,1);
});
test('확인 후 42일 남았으면 정상, 30일 경계부터 표시기한 임박',()=>{
  const checked=checkBatch(water,today);
  const current=status(checked);
  assert.equal(current.rank,5); assert.equal(current.due,'2026-12-16');
  assert.equal(current.message,'다음 확인 2026-12-16 · 표시기한 2027-01-15');
  assert.equal(nextCheckSummary({item:{name:'생수 500mL'},status:current},today),
    '지금 확인할 물품이 없어요. 다음 확인: 생수 500mL · 12월 16일(12일 후 · 표시기한 30일 전)');
  assert.equal(status(checked,'2026-12-15').rank,5);
  assert.equal(status(checked,'2026-12-16').rank,3);
});
test('점검 주기가 먼저면 해당 날짜에, 일반 점검은 30일 전부터 목록에 표시',()=>{
  const distant=checkBatch({...water,markedUntil:'2027-12-31'},today);
  assert.equal(status(distant).due,'2027-06-04');
  assert.equal(status(distant).expiryFirst,false);
  assert.equal(status(distant,'2027-06-03').rank,5);
  assert.equal(status(distant,'2027-06-04').rank,4);
  const torch={quantity:1,packedAt:today};
  assert.equal(status(torch).due,'2027-06-04');
  assert.equal(status(torch,'2027-05-05').rank,5);
  assert.equal(status(torch,'2027-06-04').rank,4);
});
test('교체는 수량을 보존하고 새 표시기한으로 계산',()=>{
  const next=replaceBatch(water,today,'2027-12-01');
  assert.equal(next.quantity,2); assert.equal(next.packedAt,today); assert.equal(status(next).rank,5);
});
test('월말, 미기록, 실제 수량 없는 초안 및 복수 묶음',()=>{
  assert.equal(batchStatus({packedAt:'2026-08-31'},bag,today).inspection,'2027-02-28');
  assert.equal(status({}).inspection,null);
  assert.equal(itemStatus({batches:[{...water,quantity:0}]},bag,today),null);
  assert.equal(itemStatus({batches:[water,{...water,markedUntil:'2026-12-01'}]},bag,today).rank,1);
});
