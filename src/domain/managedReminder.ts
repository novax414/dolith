import { isoInstant } from './taskDates.ts';
import { NATIVE_REMINDER_PROPERTY, NATIVE_REMINDER_ZONE, readLocalReminder, readReminderOffset, relativeReminderInstant, reminderLocalValue } from './reminderTime.ts';
import type { TaskTime } from './reminderTime';

const BASIS = 'todoReminderBasis';
const ACKNOWLEDGED = NATIVE_REMINDER_PROPERTY + '-done';

export function reminderProperties(at: string | undefined, zone: string, basis?: string): Record<string, unknown> {
 const local = at ? reminderLocalValue(at, zone) : undefined;
 return { todoReminderAt: at, [NATIVE_REMINDER_PROPERTY]: local, [NATIVE_REMINDER_ZONE]: local ? zone : undefined, [BASIS]: basis };
}

export function readManagedReminder(data: Record<string, unknown>, due: string | undefined, time: TaskTime | undefined) {
 const saved = isoInstant(data.todoReminderAt);
 const storedBasis = isoInstant(data[BASIS]);
 const offset = readReminderOffset(data.todoReminderOffset);
 const basis = due && time && offset !== undefined ? relativeReminderInstant(due, time, offset) : undefined;
 const zone = typeof data[NATIVE_REMINDER_ZONE] === 'string' ? data[NATIVE_REMINDER_ZONE] : undefined;
 const native = data[NATIVE_REMINDER_PROPERTY];
 const nativeAt = saved && zone && native !== reminderLocalValue(saved, zone) ? readLocalReminder(native, zone) : undefined;
 const cancel = data.status === 'done' || (offset !== undefined && !basis);
 const rescheduled = !cancel && !!basis && !!storedBasis && storedBasis !== basis;
 const at = cancel ? undefined : rescheduled ? basis : nativeAt ?? saved ?? basis;
 const acknowledged = !rescheduled && at && zone ? readLocalReminder(data[ACKNOWLEDGED], zone) : undefined;
 const handled = !!acknowledged && at?.slice(0, 16) === acknowledged.slice(0, 16);

 let changes: Record<string, unknown> | undefined;
 if (cancel && (saved || storedBasis || (zone && typeof native === 'string') || offset !== undefined)) {
  changes = { ...reminderProperties(undefined, ''), todoReminderOffset: undefined };
 } else if (time && basis && (rescheduled || !storedBasis || !saved)) {
  // Without a basis in older notes, the stored time may be a snooze. Preserve it while recording the baseline.
  changes = rescheduled || !saved
   ? reminderProperties(at, time.zone, basis)
   : { [BASIS]: basis };
 }
 if (changes && (cancel || rescheduled) && typeof data[ACKNOWLEDGED] === 'string') changes[ACKNOWLEDGED] = undefined;
 return { at, handled, offset: cancel ? undefined : offset, changes };
}
