import { isDate } from './taskDates.ts';

export function localReminderInstant(day: string, time: string): string | undefined {
 if (!isDate(day) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
 const date = new Date(day + 'T' + time + ':00');
 if (!Number.isFinite(date.getTime())) return undefined;
 const [hour, minute] = time.split(':').map(Number);
 if (date.getHours() !== hour || date.getMinutes() !== minute) return undefined;
 return date.toISOString();
}

export interface TaskTime { value: string; zone: string }
const CLOCK_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const formats = new Map<string, Intl.DateTimeFormat>();

export function readTaskTime(value: unknown, zone: unknown): TaskTime | undefined {
 if (typeof value !== 'string' || !CLOCK_TIME.test(value) || typeof zone !== 'string' || !zone || /[\r\n]/.test(zone)) return undefined;
 try {
  zoneFormatter(zone);
  return { value, zone };
 } catch { return undefined; }
}

export function readReminderOffset(value: unknown): number | undefined {
 return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10_080 ? value : undefined;
}

// Resolve a wall time in the task's saved zone. In a fold use the earlier time.
// A skipped wall time moves forward by the clock change, preserving its minutes.
function zoneFormatter(zone: string): Intl.DateTimeFormat {
 const existing = formats.get(zone);
 if (existing) return existing;
 const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', calendar: 'iso8601',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
 if (formats.size >= 32) formats.clear();
 formats.set(zone, format);
 return format;
}

function wallClock(instant: number, format: Intl.DateTimeFormat): string {
 const parts = new Map(format.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
 return parts.get('year')!.padStart(4, '0') + '-' + parts.get('month') + '-' + parts.get('day') +
  'T' + parts.get('hour') + ':' + parts.get('minute') + ':' + parts.get('second');
}

function zonedTaskInstant(day: string, time: TaskTime): number | undefined {
 if (!isDate(day)) return undefined;
 const wall = Date.parse(day + 'T' + time.value + ':00Z');
 const format = zoneFormatter(time.zone);
 const clockAt = (instant: number): number => Date.parse(wallClock(instant, format) + 'Z');
 const offsets = new Set([wall - DAY, wall, wall + DAY].map(instant => clockAt(instant) - instant));
 const candidates = [...offsets].map(offset => wall - offset)
  .map(at => ({ at, distance: clockAt(at) - wall }))
  .filter(candidate => candidate.distance >= 0)
  .sort((left, right) => left.distance - right.distance || left.at - right.at);
 return candidates[0]?.at;
}

export function relativeReminderInstant(day: string, time: TaskTime, minutesBefore: number): string | undefined {
 const instant = zonedTaskInstant(day, time);
 if (instant === undefined || readReminderOffset(minutesBefore) === undefined) return undefined;
 return new Date(instant - minutesBefore * MINUTE).toISOString();
}

// Obsidian's Date & time Properties are written without an offset.
export const NATIVE_REMINDER_PROPERTY = 'todoReminderLocal';
export const NATIVE_REMINDER_ZONE = 'todoReminderZone';

export function reminderLocalValue(at: string, zone: string): string | undefined {
 try {
  const clock = wallClock(Date.parse(at), zoneFormatter(zone));
  return clock.slice(0, 16) + ':00';
 } catch { return undefined; }
}

export function readLocalReminder(value: unknown, zone: string): string | undefined {
 if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/.test(value)) return undefined;
 const time = readTaskTime(value.slice(11, 16), zone);
 return time ? relativeReminderInstant(value.slice(0, 10), time, 0) : undefined;
}
