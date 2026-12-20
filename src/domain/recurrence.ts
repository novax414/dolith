import { isoInstant } from './taskDates.ts';

export const CADENCES = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;
export type Cadence = typeof CADENCES[number];
export interface RepeatRule { afterCompletion?: true; cadence: Cadence; interval: number; anchor: string; weekdays?: number[] }
export interface Occurrence { plannedFor: string; completedAt: string; nextDue: string; previousPlan?: string; previousStatus?: 'in-progress'; previousReminderAt?: string; undoState?: string }

const ONE_DAY = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function dayNumber(value: unknown): number {
 if (typeof value !== 'string' || !DAY.test(value) || value.startsWith('0000')) throw new Error('Invalid repeat date.');
 const time = Date.parse(value + 'T00:00:00Z');
 if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new Error('Invalid repeat date.');
 return time / ONE_DAY;
}
function dateOf(day: number): string {
 const value = new Date(day * ONE_DAY).toISOString().slice(0, 10);
 if (!DAY.test(value)) throw new Error('Next occurrence is outside the supported calendar.');
 return value;
}
function weekday(day: number): number { return ((day + 4) % 7 + 7) % 7; }
function monday(day: number): number { return day - (weekday(day) + 6) % 7; }
function record(value: unknown): value is Record<string, unknown> {
 return typeof value === 'object' && value !== null && !Array.isArray(value);
}
// Older clients must reject an unsupported schedule instead of silently
// advancing it from its anchor. Keep the existing calendar format unchanged.
export function storedRepeat(rule?: RepeatRule) {
 return rule?.afterCompletion ? { ...rule, cadence: 'after-' + rule.cadence } : rule;
}

export function readRepeat(value: unknown): RepeatRule {
 if (!record(value)) throw new Error('Invalid repeat rule.');
 const cadence = CADENCES.find(option => option === value.cadence || (value.afterCompletion === true && 'after-' + option === value.cadence));
 if (!cadence || typeof value.interval !== 'number' || !Number.isInteger(value.interval) ||
     value.interval < 1 || value.interval > 365 || (cadence === 'weekdays' && value.interval !== 1) ||
     typeof value.anchor !== 'string') throw new Error('Invalid repeat rule.');
 dayNumber(value.anchor);
 if (value.afterCompletion !== undefined && value.afterCompletion !== true) throw Error('Invalid repeat mode.');
 if (value.afterCompletion && (cadence === 'weekly' || cadence === 'weekdays')) throw Error('Choose a calendar schedule for weekdays.');
 const days: unknown = value.weekdays;
 if (cadence === 'weekly') {
  if (!Array.isArray(days) || !days.length || !days.every((day: unknown): day is number => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6)) throw new Error('Choose at least one repeat weekday.');
  return { cadence, interval: value.interval, anchor: value.anchor, weekdays: [...new Set<number>(days)].sort((a, b) => a - b) };
 }
 return { cadence, interval: value.interval, anchor: value.anchor, ...(value.afterCompletion === true && { afterCompletion: true }) };
}
export function readOccurrences(value: unknown): Occurrence[] {
 if (value === undefined) return [];
 if (!Array.isArray(value)) throw new Error('Invalid repeat history.');
 const planned = new Set<string>();
 return value.map((entry: unknown) => {
  if (!record(entry) || typeof entry.plannedFor !== 'string' || typeof entry.nextDue !== 'string' ||
      typeof entry.completedAt !== 'string' || !Number.isFinite(Date.parse(entry.completedAt)) ||
      dayNumber(entry.nextDue) <= dayNumber(entry.plannedFor)) throw new Error('Invalid repeat history.');
  if (planned.has(entry.plannedFor)) throw new Error('Duplicate recurrence history. Compare synchronized versions.');
  const previousReminderAt = isoInstant(entry.previousReminderAt);
  if (entry.previousPlan !== undefined) dayNumber(entry.previousPlan);
  planned.add(entry.plannedFor);
  return { plannedFor: entry.plannedFor, completedAt: entry.completedAt, nextDue: entry.nextDue, ...(typeof entry.previousPlan === 'string' && { previousPlan: entry.previousPlan }), ...(entry.previousStatus === 'in-progress' ? { previousStatus: entry.previousStatus } : {}),
   ...(previousReminderAt ? { previousReminderAt } : {}),
   ...(typeof entry.undoState === 'string' && entry.undoState.length <= 2048 ? { undoState: entry.undoState } : {}) };
 });
}
function calendarDay(year: number, month: number, day: number): number {
 const date = new Date(0);
 date.setUTCFullYear(year, month + 1, 0);
 const limit = date.getUTCDate();
 date.setUTCFullYear(year, month, Math.min(day, limit));
 return date.getTime() / ONE_DAY;
}
export function firstOccurrence(rule: RepeatRule, onOrAfter: string): string {
 return scheduledAfter(rule, dayNumber(onOrAfter) - 1);
}

/** Compute the first uncompleted scheduled day after the planned and local completion days. */
export function nextOccurrence(rule: RepeatRule, plannedFor: string, completedOn: string, completedDates?: ReadonlySet<string>): string {
 const cutoff = Math.max(dayNumber(plannedFor), dayNumber(completedOn));
 const schedule = rule.afterCompletion ? { ...rule, anchor: dateOf(cutoff) } : rule;
 let next = scheduledAfter(schedule, cutoff);
 // A manual move can put an occurrence before one or more already completed dates.
 while (completedDates?.has(next)) next = scheduledAfter(schedule, dayNumber(next));
 return next;
}

function scheduledAfter(rule: RepeatRule, after: number): string {
 const anchor = dayNumber(rule.anchor);
 const cutoff = Math.max(after, anchor - 1);
 switch (rule.cadence) {
  case 'daily': return dateOf(anchor + (Math.floor((cutoff - anchor) / rule.interval) + 1) * rule.interval);
  case 'weekdays': {
   let day = cutoff + 1;
   while ([0, 6].includes(weekday(day))) day++;
   return dateOf(day);
  }
  case 'weekly': {
   const start = monday(anchor);
   const block = rule.interval * 7;
   let week = start + Math.floor((monday(cutoff) - start) / block) * block;
   const offsets = (rule.weekdays ?? [weekday(anchor)]).map(day => (day + 6) % 7).sort((a,b) => a-b);
   for (;;) {
    for (const offset of offsets) if (week + offset > cutoff) return dateOf(week + offset);
    week += block;
   }
  }
  default: {
   const start = new Date(anchor * ONE_DAY);
   const current = new Date(cutoff * ONE_DAY);
   const months = (current.getUTCFullYear() - start.getUTCFullYear()) * 12 + current.getUTCMonth() - start.getUTCMonth();
   const interval = rule.interval * (rule.cadence === 'yearly' ? 12 : 1);
   let offset = Math.max(0, Math.floor(months / interval)) * interval;
   let next = calendarDay(start.getUTCFullYear(), start.getUTCMonth() + offset, start.getUTCDate());
   if (next <= cutoff) {
    offset += interval;
    next = calendarDay(start.getUTCFullYear(), start.getUTCMonth() + offset, start.getUTCDate());
   }
   return dateOf(next);
  }
 }
}
