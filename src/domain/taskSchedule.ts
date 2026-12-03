import { isoInstant } from './taskDates.ts';
import { readReminderOffset, readTaskTime, relativeReminderInstant } from './reminderTime.ts';
import type { TaskTime } from './reminderTime';
import type { Task } from './task';
import type { TaskEdit } from './taskDocument';

interface Schedule {
 taskTime?: TaskTime;
 reminderAt?: string;
 reminderOffset?: number;
}

export function taskSchedule(before: Partial<Task>, edit: Pick<TaskEdit, 'due' | 'taskTime' | 'reminderAt' | 'reminderOffset'>): Schedule {
 const due = edit.due || undefined;
 const time = edit.taskTime === undefined ? before.taskTime : edit.taskTime && readTaskTime(edit.taskTime.value, edit.taskTime.zone);
 if (edit.taskTime && !time) throw new Error('Choose a valid task time.');
 const taskTime = due ? time ?? undefined : undefined;
 const offset = edit.reminderOffset === undefined ? before.reminderOffset : readReminderOffset(edit.reminderOffset);
 if (edit.reminderOffset != null && offset === undefined) throw new Error('Choose a valid reminder offset.');
 const reminderOffset = taskTime ? offset : undefined;
 const explicitAt = isoInstant(edit.reminderAt);
 if (edit.reminderAt && !explicitAt) throw new Error('Choose a valid reminder date and time.');

 let reminderAt = edit.reminderAt === undefined ? before.reminderAt : explicitAt;
 const scheduleChanged = due !== before.due || JSON.stringify(taskTime) !== JSON.stringify(before.taskTime) ||
  reminderOffset !== before.reminderOffset;
 if (reminderOffset !== undefined && taskTime && due && (scheduleChanged || !reminderAt)) {
  reminderAt = relativeReminderInstant(due, taskTime, reminderOffset);
 } else if (before.reminderOffset !== undefined && reminderOffset === undefined && edit.reminderOffset !== null) {
  reminderAt = undefined;
 }
 return { taskTime, reminderAt, reminderOffset };
}
