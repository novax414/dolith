import { addCaptureDays, captureCalendarDate, captureWeekday, foldCapturePhrase, suggestCaptureDate } from './captureDate.ts';
import type { CaptureDate } from './captureDate';
import { firstOccurrence, nextOccurrence } from './recurrence.ts';
import type { Cadence, RepeatRule } from './recurrence';

const weekdays = new Map([
 ['pondeli', 1], ['utery', 2], ['streda', 3], ['stredu', 3], ['stredy', 3], ['ctvrtek', 4], ['ctvrtku', 4],
 ['patek', 5], ['patku', 5], ['sobota', 6], ['sobotu', 6], ['soboty', 6], ['nedele', 0], ['nedeli', 0],
]);
const months = ['ledna', 'unora', 'brezna', 'dubna', 'kvetna', 'cervna', 'cervence', 'srpna', 'zari', 'rijna', 'listopadu', 'prosince'];
const relativeDays = new Map([['dnes', 0], ['dneska', 0], ['zitra', 1], ['pozitri', 2]]);
const repeatUnits = new Map<string, Cadence>([['den', 'daily'], ['tyden', 'weekly'], ['mesic', 'monthly'], ['rok', 'yearly']]);
const weekdayModifiers = /^(v|ve|do|pristi|tento|tuhle|tuto|kazde|kazdy|kazdou) (\p{L}+)$/u;

function calendarDate(text: string, today: string): string | undefined {
 const numeric = /^(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?$/u.exec(text);
 if (numeric) return captureCalendarDate(today, Number(numeric[2]), Number(numeric[1]), numeric[3] ? Number(numeric[3]) : undefined);
 const named = /^(\d{1,2})\.?\s+(\p{L}+)(?:\s+(\d{4}))?$/u.exec(text);
 if (!named) return;
 const month = months.indexOf(named[2]!) + 1;
 return month ? captureCalendarDate(today, month, Number(named[1]), named[3] ? Number(named[3]) : undefined) : undefined;
}

export function parseCzechPhrase(phrase: string, today: string): CaptureDate | undefined {
 const text = foldCapturePhrase(phrase).replace(/^az /u, '');
 const offset = relativeDays.get(text);
 if (offset !== undefined) return { due: addCaptureDays(today, offset) };
 const todayWeekday = captureWeekday(today);
 if (text === 'pristi tyden') return { due: addCaptureDays(today, 7 - (todayWeekday + 6) % 7) };

 const relative = /^(za|kazdy|kazde|kazdych) ([1-9]\d{0,2}) (den|dny|dni|tyden|tydny|tydnu|mesic|mesice|mesicu|rok|roky|let)$/u.exec(text);
 if (relative || text === 'pristi mesic') {
  const unit = relative?.[3] ?? 'mesic';
  const interval = relative ? Number(relative[2]) : 1;
  if (interval > 365) return;
  const cadence: Cadence = unit.startsWith('mesic') ? 'monthly' : /^(rok|let)/u.test(unit) ? 'yearly' : unit.startsWith('ty') ? 'weekly' : 'daily';
  const rule: RepeatRule = { cadence, interval, anchor: today, ...(cadence === 'weekly' ? { weekdays: [todayWeekday] } : {}) };
  return relative && relative[1] !== 'za' ? { due: firstOccurrence(rule, today), rule } : { due: nextOccurrence(rule, today, today) };
 }

 const named = weekdayModifiers.exec(text);
 const weekday = named ? weekdays.get(named[2]!) : undefined;
 if (named && weekday !== undefined) {
  const modifier = named[1]!;
  const repeating = modifier.startsWith('kazd');
  const sameWeek = /^(tento|tuhle|tuto)$/u.test(modifier);
  const weekOffset = (weekday + 6) % 7 - (todayWeekday + 6) % 7;
  if (sameWeek && weekOffset < 0) return;
  const upcoming = (weekday - todayWeekday + 7) % 7;
  const offset = modifier === 'pristi' ? weekOffset + 7 : sameWeek ? weekOffset :
   upcoming || (repeating || modifier === 'do' ? 0 : 7);
  const due = addCaptureDays(today, offset);
  return repeating ? { due, rule: { cadence: 'weekly', interval: 1, anchor: due, weekdays: [weekday] } } : { due };
 }

 const unit = /^kazdy (den|tyden|mesic|rok)$/u.exec(text);
 const cadence = unit ? repeatUnits.get(unit[1]!) : /^(kazde pracovni dny|kazdy pracovni den)$/u.test(text) ? 'weekdays' : undefined;
 if (cadence) {
  const rule: RepeatRule = { cadence, interval: 1, anchor: today, ...(cadence === 'weekly' ? { weekdays: [todayWeekday] } : {}) };
  const due = firstOccurrence(rule, today);
  return { due, rule: { ...rule, anchor: due } };
 }
 const due = calendarDate(text, today);
 return due ? { due } : undefined;
}

export function suggestCzechDate(input: string, today: string) {
 return suggestCaptureDate(input, today, parseCzechPhrase);
}
