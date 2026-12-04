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
  // A checked, dated batch returns at its next cycle or its expiry reminder.
  // Other inspections already enter the list during the preceding 30 days.
  const inspectionStart = inspection && ((!batch.markedUntil && !batch.nextInspection) || (batch.lastCheckedAt && batch.markedUntil)
    ? inspection : minusDays(inspection, 30));
  const expiryStart = batch.markedUntil && minusDays(batch.markedUntil, 30);
  const expiryFirst = Boolean(expiryStart && (!inspectionStart || expiryStart <= inspectionStart));
  const nextCheck = expiryFirst ? expiryStart : inspectionStart;
  let rank, message, secondary = '';
  if (expiry < 0) {
    rank = 1; message = '표시기한이 지났어요. 교체하세요.';
    secondary = '제품 표시기한 ' + batch.markedUntil;
  } else if (days < 0) {
    rank = 2; message = `점검일이 ${-days}일 지났어요.`;
    if (batch.markedUntil) secondary = expiry ? `제품 표시기한은 ${expiry}일 남았어요.` : '제품 표시기한이 오늘이에요.';
  } else if (expiry <= 30) {
    rank = 3; message = expiry ? `표시기한이 ${expiry}일 남았어요.` : '표시기한이 오늘이에요.';
    if (inspection) secondary = '점검 기준일 ' + inspection;
  } else if (inspectionStart && inspectionStart <= today) {
    rank = 4; message = days ? `${days}일 뒤 점검해요.` : '오늘 점검해요.';
  } else {
    rank = 5; message = nextCheck ? '다음 확인 ' + nextCheck : '점검 기준 날짜가 미기록이에요.';
    if (nextCheck && batch.markedUntil) message += ' · 표시기한 ' + batch.markedUntil;
  }
  const due = rank === 5 ? nextCheck : (rank === 1 || rank === 3 ? batch.markedUntil : inspection);
  return {batch, rank, due, inspection, message, secondary, expiryFirst};
}

export function nextCheckSummary(row, today) {
  const prefix = '지금 확인할 물품이 없어요.';
  if (!row) return prefix + ' 다음 확인 일정이 미기록이에요.';
  const {due, expiryFirst} = row.status;
  const [, month, day] = due.split('-').map(Number);
  const reason = expiryFirst ? ' · 표시기한 30일 전' : '';
  return `${prefix} 다음 확인: ${row.item.name} · ${month}월 ${day}일(${dayDifference(due,today)}일 후${reason})`;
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
    dateType:markedUntil ? (['none','unknown'].includes(batch.dateType) ? 'other' : batch.dateType) : 'none'};
}

export function inspectionOverview(bag, today) {
  const rows = bag.items.map(item => ({ item, status: itemStatus(item, bag, today) }));
  const prioritized = [...rows].sort((a, b) =>
    compareStatus(a.status ?? {rank: 6}, b.status ?? {rank: 6}) || a.item.name.localeCompare(b.item.name));
  return { rows, prioritized, tasks: prioritized.filter(row => row.status && row.status.rank < 5),
    next: prioritized.find(row => row.status?.due) };
}
