// A single, locally generated reminder. No subscription or inventory data leaves the app.
import {localToday} from './logic.mjs';

const encoder = new TextEncoder();
const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const escapeText = text => text.replaceAll('\\','\\\\').replace(/\r\n?|\n/g,'\\n').replaceAll(',', '\\,').replaceAll(';', '\\;');

function fold(line) {
  let result = '', bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { result += '\r\n '; bytes = 1; }
    result += char;
    bytes += size;
  }
  return result;
}

export function suggestedDay(due, now = new Date()) {
  const today = localToday(now);
  if (due && due > today) return due;
  const day = new Date(now);
  if (day.getHours() >= 9) day.setDate(day.getDate() + 1);
  return localToday(day);
}

export function inspectionCalendar({item, batch, date, time}, now = new Date()) {
  const start = new Date(date + 'T' + time + ':00');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      localToday(start) !== date || start.getHours() !== Number(time.slice(0,2)) || start <= now)
    throw new Error('현재보다 뒤의 날짜와 시간을 선택해 주세요.');
  const title = escapeText('생존가방 점검 · ' + item.name);
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Barodaebi//Bag inspection//KO','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:' + item.id + '.' + batch.id + '@barodaebi.pages.dev','DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(start),'DURATION:PT10M','SUMMARY:' + title,
    'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:' + title,'END:VALARM',
    'END:VEVENT','END:VCALENDAR'
  ].map(fold).join('\r\n') + '\r\n';
}
