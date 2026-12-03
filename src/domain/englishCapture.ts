import { firstOccurrence, nextOccurrence } from './recurrence.ts';
import type { Cadence, RepeatRule } from './recurrence';
import { isDate } from './taskDates.ts';
import { addCaptureDays, captureCalendarDate, captureWeekday, suggestCaptureDate } from './captureDate.ts';
import type { CaptureDate } from './captureDate';

const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayNames = /^(sun(?:day)?|mon(?:day)?|tue(?:sday|s)?|wed(?:nesday)?|thu(?:rsday|rs)?|fri(?:day)?|sat(?:urday)?)\.?$/u;
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthNames = /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?$/u;
const units = new Map<string, Cadence>([['day','daily'], ['week','weekly'], ['month','monthly'], ['year','yearly']]);
const aliases = new Map<string, Cadence>([['daily','daily'], ['weekly','weekly'], ['monthly','monthly'], ['yearly','yearly']]);
const dateWord = new Map([['today',0], ['tomorrow',1], ['day after tomorrow',2], ['the day after tomorrow',2]]);
function namedDay(value: string): number {
 return dayNames.test(value) ? weekdays.indexOf(value.slice(0,3)) : -1;
}
function singleDate(phrase: string, today: string): string | undefined {
 const text = phrase.replace(/^(?:on|by)\s+/u, '');
 const offset = dateWord.get(text);
 if (offset !== undefined) return addCaptureDays(today, offset);
 if (text === 'next week') return addCaptureDays(today, 7 - (captureWeekday(today) + 6) % 7);
 if (text === 'next month') return nextOccurrence({ cadence:'monthly', interval:1, anchor:today }, today, today);
 if (isDate(text)) return text;
 const relative = /^in ([1-9]\d{0,2}) (day|week|month|year)s?$/u.exec(text);
 if (relative) {
  const interval = Number(relative[1]);
  if (interval > 365) return;
  const cadence = units.get(relative[2]!)!;
  if (cadence === 'daily' || cadence === 'weekly') return addCaptureDays(today, interval * (cadence === 'daily' ? 1 : 7));
  return nextOccurrence({ cadence, interval, anchor:today }, today, today);
 }
 const day = /^(?:(this|next) )?([a-z]+\.?)$/u.exec(text);
 const number = day ? namedDay(day[2]!) : -1;
 if (number >= 0) {
  const weekOffset = (number + 6) % 7 - (captureWeekday(today) + 6) % 7;
  if (day?.[1] === 'next') return addCaptureDays(today, weekOffset + 7);
  if (day?.[1] === 'this') return weekOffset >= 0 ? addCaptureDays(today, weekOffset) : undefined;
  return addCaptureDays(today, (number - captureWeekday(today) + 7) % 7 || 7);
 }
 const us = /^([a-z]+\.?) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/u.exec(text);
 const intl = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+\.?)(?:,? (\d{4}))?$/u.exec(text);
 const month = us?.[1] ?? intl?.[2];
 const year = us?.[3] ?? intl?.[3];
 if (month && monthNames.test(month)) return captureCalendarDate(today, months.indexOf(month.slice(0,3)) + 1, Number(us?.[2] ?? intl?.[1]), year ? Number(year) : undefined);
 const numeric = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/u.exec(text);
 if (!numeric) return;
 const first = Number(numeric[1]), second = Number(numeric[2]);
 if ((first > 12) === (second > 12)) return;
 return captureCalendarDate(today, Math.min(first, second), Math.max(first, second), numeric[3] ? Number(numeric[3]) : undefined);
}

function recurringDate(phrase: string, today: string): { due: string; rule: RepeatRule } | undefined {
 const start = /^(.*?) (?:starting|from) (.+)$/u.exec(phrase);
 const anchor = start ? singleDate(start[2]!, today) : today;
 if (!anchor || !isDate(anchor)) return;
 const text = start?.[1] ?? phrase;
 const every = /^every (?:(other|[1-9]\d{0,2}) )?(.+)$/u.exec(text);
 const interval = every?.[1] === 'other' ? 2 : Number(every?.[1] ?? '1');
 if (interval > 365) return;
 const frequency = every?.[2] ?? text;
 let cadence = every ? units.get(frequency.replace(/s$/u, '')) : aliases.get(frequency);
 let selected: number[] | undefined;
 if (/^weekdays?$/u.test(frequency) && interval === 1) cadence = 'weekdays';
 if (/^weekends?$/u.test(frequency) && (every || frequency === 'weekends')) {
  cadence = 'weekly';
  selected = [0,6];
 }
 if (every && !cadence) {
  const days = frequency.replace(/^weeks? on /u, '').split(/,\s*(?:and )?| and /u).map(namedDay);
  if (days.some(day => day < 0)) return;
  cadence = 'weekly';
  selected = [...new Set(days)].sort((a,b) => a-b);
 }
 if (!cadence) return;
 const rule: RepeatRule = { cadence, interval, anchor, ...(cadence === 'weekly' ? { weekdays: selected ?? [captureWeekday(anchor)] } : {}) };
 return { due: firstOccurrence(rule, today), rule };
}

export function parseEnglishPhrase(phrase: string, today: string): CaptureDate | undefined {
 const text = phrase.toLowerCase();
 const recurring = recurringDate(text, today);
 if (recurring) return recurring;
 const due = singleDate(text, today);
 return due ? { due } : undefined;
}

export function suggestEnglishDate(input: string, today: string) {
 return suggestCaptureDate(input, today, parseEnglishPhrase);
}
