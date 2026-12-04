import test from 'node:test';
import assert from 'node:assert/strict';
import {batchStatus, checkBatch, replaceBatch, itemStatus} from '../../web/public/bag-lab/inspection.mjs';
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
  assert.equal(status(checked).rank,5); assert.equal(status(checked).due,water.markedUntil);
  assert.equal(status(checked,'2026-12-16').rank,3);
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
