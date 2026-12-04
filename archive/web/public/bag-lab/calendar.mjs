// A single, locally generated reminder. No subscription or inventory data leaves the app.
import {localToday} from './logic.mjs';

const encoder = new TextEncoder();
const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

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

export function inspectionCalendar(now = new Date()) {
  const day=suggestedDay(null,now).replaceAll('-','');
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Barodaebi//Bag inspection//KO','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:quarterly-bag-inspection@barodaebi.pages.dev','DTSTAMP:'+stamp(now),
    'DTSTART:'+day+'T090000','DURATION:PT10M','RRULE:FREQ=MONTHLY;INTERVAL=3',
    'SUMMARY:생존가방 점검','DESCRIPTION:생존가방을 확인해 주세요. https://barodaebi.pages.dev/bag-lab/alpha.html',
    'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:생존가방 점검','END:VALARM',
    'END:VEVENT','END:VCALENDAR'
  ].map(fold).join('\r\n')+'\r\n';
}
