import {dayDifference, minusDays} from './logic.mjs';

function addMonths(iso, months) {
  const [year, month, day] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0));
  last.setUTCDate(Math.min(day, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function inspectionSchedule(batch, bag) {
  const tasks = [];
  const months = bag.inspectionMonths ?? 6;
  const last = batch.lastCheckedAt;
  if (batch.markedUntil) {
    const review = last ? addMonths(last, months) : minusDays(batch.markedUntil, bag.rotationLeadDays);
    tasks.push({kind:'rotation', due:review < batch.markedUntil ? review : batch.markedUntil});
  }
  const anchor = last || batch.packedAt;
  const inspection = batch.nextInspection || (!batch.markedUntil && anchor ? addMonths(anchor, months) : null);
  if (inspection) tasks.push({kind:'inspection', due:inspection});
  return tasks.sort((a, b) => a.due.localeCompare(b.due));
}

export function inspectionDate(batch, bag) {
  return inspectionSchedule(batch, bag)[0]?.due ?? null;
}

export function batchStatus(batch, bag, today) {
  const inspection = inspectionDate(batch, bag);
  const days = inspection ? dayDifference(inspection, today) : Infinity;
  const expiry = batch.markedUntil ? dayDifference(batch.markedUntil, today) : Infinity;
  let rank, message, secondary = '';
  if (expiry < 0) {
    rank = 1; message = '표시기한이 지났어요. 교체하세요.';
    secondary = '제품 표시기한 ' + batch.markedUntil;
  } else if (days < 0) {
    rank = 2; message = `점검일이 ${-days}일 지났어요.`;
    if (batch.markedUntil) secondary = expiry ? `제품 표시기한은 ${expiry}일 남았어요.` : '제품 표시기한이 오늘이에요.';
  } else if (expiry <= 30) {
    rank = 3; message = expiry ? `표시기한이 ${expiry}일 남았어요.` : '표시기한이 오늘이에요.';
    if (inspection) secondary = '다음 점검 ' + inspection;
  } else if (days <= 30) {
    rank = 4; message = days ? `${days}일 뒤 점검해요.` : '오늘 점검해요.';
  } else {
    rank = 5; message = inspection ? '다음 점검 ' + inspection : '점검 기준 날짜가 미기록이에요.';
  }
  const due = rank === 1 || rank === 3 ? batch.markedUntil : inspection;
  return {batch, rank, due, inspection, message, secondary};
}

export function compareStatus(a, b) {
  return a.rank - b.rank || (a.due ?? '9999').localeCompare(b.due ?? '9999');
}

export function itemStatus(item, bag, today) {
  return item.batches.filter(b => b.quantity > 0)
    .map(b => batchStatus(b, bag, today)).sort(compareStatus)[0] ?? null;
}

export function checkBatch(batch, today) {
  return {...batch, lastCheckedAt:today, nextInspection:null};
}

export function replaceBatch(batch, today, markedUntil) {
  return {...batch, packedAt:today, lastCheckedAt:null, nextInspection:null, markedUntil,
    dateType:markedUntil ? (batch.dateType === 'none' ? 'other' : batch.dateType) : 'none'};
}
