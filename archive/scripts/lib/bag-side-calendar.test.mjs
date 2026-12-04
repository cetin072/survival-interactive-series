import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectionCalendar, suggestedDay} from '../../web/public/bag-lab/calendar.mjs';
import {checkBatch, inspectionDate} from '../../web/public/bag-lab/inspection.mjs';
import {bagReminderPlan} from '../../web/public/bag-lab/reminder-plan.mjs';
import {emptyBag} from '../../web/public/bag-lab/personal.mjs';
import {itemCard, itemDetails, taskRow} from '../../web/public/bag-lab/inventory-ui.mjs';

const now=new Date(2030, 0, 1, 8, 30);
const batch={id:'b2',quantity:1,dateType:'other',markedUntil:'2030-03-10',nextInspection:'2029-12-02'};
const item={id:'water',name:'생수, 물; '+ '한'.repeat(50),category:'water',unit:'병',target:1,orderedQuantity:0,batches:[batch]};


test('점검 일정은 UTF-8 줄 길이, 현지 시각, 알림과 재다운로드 식별자를 보존한다',()=>{
  const ics=inspectionCalendar(now);
  const lines=ics.split('\r\n');
  assert.ok(lines.every(line=>Buffer.byteLength(line)<=75));
  const unfolded=ics.replaceAll('\r\n ','');
  assert.ok(lines.includes('SUMMARY:생존가방 점검'));
  assert.ok(lines.includes('UID:quarterly-bag-inspection@barodaebi.pages.dev'));
  assert.ok(lines.includes('DTSTART:20300101T090000'));
  assert.ok(lines.includes('RRULE:FREQ=MONTHLY;INTERVAL=3'));
  assert.ok(unfolded.includes('https://barodaebi.pages.dev/bag-lab/alpha.html'));
  assert.ok(!unfolded.includes(item.name));
  assert.ok(lines.includes('TRIGGER:PT0M'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('지난 시각과 잘못된 날짜를 거절하고 달력 기본값을 미래 시각으로 제안한다',()=>{
  assert.equal(suggestedDay(null,now),'2030-01-01');
  assert.equal(suggestedDay('2029-10-20',new Date(2030,0,1,9)),'2030-01-02');
  assert.equal(suggestedDay('2030-02-05',now),'2030-02-05');
  assert.match(inspectionCalendar(new Date(2030,0,1,9)),/DTSTART:20300102T090000/);
});

test('대시보드와 알림 목록은 별도 점검일과 확인 후의 날짜를 함께 반영한다',()=>{
  const bag={...emptyBag(),items:[item]};
  const plan=()=>bagReminderPlan(bag,{enabled:false,time:'09:00'},now).map(event=>event.due);
  assert.equal(inspectionDate(batch,bag),'2029-12-02');
  assert.equal(plan()[0],'2029-12-02');
  bag.items=[{...item,batches:[checkBatch(batch,'2030-01-01')]}];
  assert.deepEqual(plan(),['2030-03-10']);
});

test('대시보드와 상세 기록의 작업 버튼은 실제 묶음 ID를 전달한다',()=>{
  const row={item,status:{rank:2,message:'점검',batch}};
  for(const html of [taskRow(row),itemCard(row,emptyBag(),'2030-01-01')]) {
    assert.doesNotMatch(html,/\[object Object\]/);
    assert.match(html,/data-mode="check"[^>]*data-batch-id="b2"/);
    assert.doesNotMatch(html,/data-mode="calendar"/);
  }
  assert.match(itemDetails(item,row.status,emptyBag(),'2030-01-01'),/data-mode="replace"[^>]*data-batch-id="b2"/);
  assert.equal((itemCard(row).match(/<button/g)||[]).length,1);
});
