import { readRepeat } from '../domain/recurrence.ts';
import { readReminderOffset, readTaskTime } from '../domain/reminderTime.ts';
import { isoInstant } from '../domain/taskDates.ts';
import { isDate, readTask } from '../domain/task.ts';
import type { TaskDocument, TaskEdit } from '../domain/taskDocument';
export interface DetailDraft { document: TaskDocument; edit: TaskEdit }
export interface DetailSession { details: Record<string, DetailDraft>; selectedDetail: string }
export const EMPTY_SESSION: DetailSession = { details: {}, selectedDetail: '' };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
export function readDetailSession(value: unknown): DetailSession {
 if (!record(value) || !record(value.details)) return EMPTY_SESSION;
 const entries: [string, DetailDraft][] = [];
 for (const [key, draft] of Object.entries(value.details)) {
  if (!record(draft) || !record(draft.document) || !record(draft.edit) || !record(draft.document.task)) continue;
  const { document, edit } = draft; const task = draft.document.task;
  if (!record(task) || typeof task.path !== 'string' || typeof document.source !== 'string' || typeof document.body !== 'string' || typeof edit.title !== 'string' || typeof edit.body !== 'string' || !strings(edit.lists) || !strings(edit.related) || (edit.due !== undefined && typeof edit.due !== 'string') || (edit.important !== undefined && typeof edit.important !== 'boolean')) continue;
  try {
   const time = record(task.taskTime) ? task.taskTime : undefined;
   const validated = readTask(task.path, { ...task, type: 'todo-task', todoRepeat: task.repeatRule, todoReminderAt: task.reminderAt, todoReminderOffset: task.reminderOffset, todoTime: time?.value, todoTimeZone: time?.zone, todoOccurrences: task.occurrences });
   if (edit.todoPlanned !== undefined && !isDate(edit.todoPlanned)) continue;
   if (edit.reminderAt != null && !isoInstant(edit.reminderAt)) continue;
   const timeEdit = edit.taskTime == null ? edit.taskTime : record(edit.taskTime) ? readTaskTime(edit.taskTime.value, edit.taskTime.zone) : undefined;
   const offset = edit.reminderOffset == null ? edit.reminderOffset : readReminderOffset(edit.reminderOffset);
   if ((edit.taskTime != null && !timeEdit) || (edit.reminderOffset != null && offset === undefined)) continue;
   const reminderAt = edit.reminderAt === null ? null : isoInstant(edit.reminderAt);
   entries.push([key, { document: { task: validated, source: document.source, body: document.body }, edit: { title: edit.title, body: edit.body, due: edit.due, todoPlanned: edit.todoPlanned, reminderAt, reminderOffset: offset, taskTime: timeEdit, important: edit.important, repeatRule: edit.repeatRule === null ? null : edit.repeatRule === undefined ? undefined : readRepeat(edit.repeatRule), lists: edit.lists, related: edit.related } }]);
  } catch { /* Ignore invalid restored state; no note is changed. */ }
 }
 const details = Object.fromEntries(entries);
 return { details, selectedDetail: typeof value.selectedDetail === 'string' && Object.prototype.hasOwnProperty.call(details, value.selectedDetail) ? value.selectedDetail : '' };
}

export function isDetailDirty(draft: DetailDraft): boolean {
 const { task, body } = draft.document;
 const reminderChanged = draft.edit.reminderAt !== undefined && (draft.edit.reminderAt ?? undefined) !== task.reminderAt;
 const claimedTime = draft.edit.taskTime === undefined ? task.taskTime : draft.edit.taskTime ?? undefined;
 const claimedOffset = draft.edit.reminderOffset === undefined ? task.reminderOffset : draft.edit.reminderOffset ?? undefined;
 return reminderChanged || claimedOffset !== task.reminderOffset || JSON.stringify(claimedTime) !== JSON.stringify(task.taskTime) || (draft.edit.important ?? task.important ?? false) !== (task.important ?? false) || JSON.stringify(draft.edit.repeatRule ?? undefined) !== JSON.stringify(task.repeatRule) || draft.edit.title !== task.title || draft.edit.body !== body || draft.edit.todoPlanned !== task.todoPlanned || draft.edit.due !== task.due || JSON.stringify(draft.edit.lists) !== JSON.stringify(task.lists) || JSON.stringify(draft.edit.related) !== JSON.stringify(task.related);
}
