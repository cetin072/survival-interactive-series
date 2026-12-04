import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBag,newBatch,backupText,parseBackup} from '../../web/public/bag-lab/personal.mjs';
import {inspectionDate,batchStatus} from '../../web/public/bag-lab/inspection.mjs';
import {itemCard} from '../../web/public/bag-lab/inventory-ui.mjs';
test('기존 날짜 없음과 새 미입력 상태는 복원을 거쳐도 구분된다',()=>{
  for(const dateType of ['none','unknown','other']){
    const bag=emptyBag();
    const batch={...newBatch(2),dateType,packedAt:'2026-12-05',markedUntil:dateType==='other'?'2028-06-10':null};
    const item={id:'water',name:'생수',category:'water',unit:'병',target:2,orderedQuantity:0,batches:[batch]};
    bag.items=[item];assert.deepEqual(parseBackup(backupText(bag)),bag);
    const status=batchStatus(batch,bag,'2026-12-05');
    if(!batch.markedUntil){assert.equal(inspectionDate(batch,bag),'2027-06-05');assert.equal(status.due,'2027-06-05');}
    assert.equal(itemCard({item,status}).includes('기한 입력'),dateType==='unknown');
  }
});
