import type { App } from 'obsidian';
import { localReminderInstant, readReminderOffset, readTaskTime, relativeReminderInstant } from '../domain/reminderTime';
import type { TaskTime } from '../domain/reminderTime';
import type { TaskEdit } from '../domain/taskDocument';
import { isDate, localDate } from '../domain/task';
import { PluginModal } from './PluginModal';

export type ScheduleEdit = Pick<TaskEdit, 'taskTime' | 'reminderAt' | 'reminderOffset'>;
export interface ReminderRequest extends ScheduleEdit {
 due?: string;
 timeOnly?: boolean;
 apply: (edit: ScheduleEdit) => void;
}
export type PickReminder = (request: ReminderRequest, anchor: HTMLElement) => void;

function clockLabel(date: Date): string {
 return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}

export class ReminderModal extends PluginModal {
 constructor(app: App, private request: ReminderRequest) { super(app); }

 onOpen(): void {
  const { reminderAt, reminderOffset, due, taskTime, timeOnly, apply } = this.request;
  this.setTitle(timeOnly ? 'Task time' : 'Remind me');
  this.contentEl.addClass('obsidian-todo-ui');
  const form = this.contentEl.createEl('form', { cls: 'todo-reminder-form' });
  const method = !timeOnly && due ? form.createEl('label', { text: 'When' }).createEl('select', { attr: { 'aria-label': 'When' } }) : undefined;
  if (method) {
   method.createEl('option', { text: 'At a date and time', attr: { value: 'absolute' } });
   method.createEl('option', { text: 'Relative to task time', attr: { value: 'relative' } });
   method.value = reminderOffset == null ? 'absolute' : 'relative';
  }
  const when = form.createDiv('todo-reminder-when');
  const dateLabel = when.createEl('label', { text: 'Date' });
  const date = dateLabel.createEl('input', { attr: { type: 'date', 'aria-required': 'true' } });
  const timeLabel = when.createEl('label', { text: 'Time' });
  const time = timeLabel.createEl('input', { attr: { type: 'time', 'aria-required': 'true' } });
  const offsetLabel = when.createEl('label', { text: 'Reminder' });
  const offset = offsetLabel.createEl('select', { attr: { 'aria-label': 'Reminder' } });
  const choices = new Map([[0, 'At task time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [1440, '1 day before']]);
  if (reminderOffset != null && !choices.has(reminderOffset)) choices.set(reminderOffset, reminderOffset + ' minutes before');
  for (const [minutes, label] of choices) offset.createEl('option', { text: label, attr: { value: String(minutes) } });
  offset.value = String(reminderOffset ?? 30);

  const suggested = new Date(Date.now() + 60 * 60_000);
  const absolute = reminderAt ? new Date(reminderAt) : suggested;
  date.value = reminderAt ? localDate(absolute) :
   isDate(due) && due >= localDate(suggested) ? due : localDate(suggested);
  let priorMode: 'absolute' | 'relative' | undefined;
  let absoluteTime = clockLabel(absolute);
  let relativeTime = taskTime?.value ?? '09:00';
  const zone = taskTime?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const context = form.createEl('p', { cls: 'todo-muted' });
  const error = form.createEl('p', { attr: { role: 'alert' } });
  const updateMode = () => {
   const mode = timeOnly || method?.value === 'relative' ? 'relative' : 'absolute';
   if (mode !== priorMode) {
    if (priorMode === 'absolute') absoluteTime = time.value;
    if (priorMode === 'relative') relativeTime = time.value;
    time.value = mode === 'relative' ? relativeTime : absoluteTime;
   }
   dateLabel.hidden = date.disabled = mode === 'relative';
   offsetLabel.hidden = offset.disabled = mode === 'absolute' || !!timeOnly;
   timeLabel.firstChild!.textContent = mode === 'relative' ? 'Task time' : 'Time';
   context.setText(mode === 'relative' ? 'Time zone: ' + zone : 'Times use this device’s time zone.');
   error.setText('');
   priorMode = mode;
  };
  if (method) method.onchange = updateMode;
  updateMode();

  const actions = form.createDiv('modal-button-container');
  if (timeOnly ? !!taskTime : !!reminderAt || reminderOffset != null) {
   const remove = actions.createEl('button', { text: timeOnly ? 'Remove time' : 'Remove reminder', attr: { type: 'button' } });
   remove.onclick = () => {
    apply(timeOnly ? { taskTime: null, ...(reminderOffset != null ? { reminderOffset: null, reminderAt: null } : {}) }
     : { reminderAt: null, reminderOffset: null });
    this.close();
   };
  }
  const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
  cancel.onclick = () => this.close();
  actions.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'submit' } });
  form.onsubmit = event => {
   event.preventDefault();
   if (timeOnly || method?.value === 'relative') {
    const taskTime: TaskTime | undefined = readTaskTime(time.value, zone);
    if (!taskTime || !due) { error.setText('Add a valid date and task time.'); return; }
    if (timeOnly) { apply({ taskTime }); this.close(); return; }
    const reminderOffset = readReminderOffset(Number(offset.value));
    const reminderAt = reminderOffset === undefined ? undefined : relativeReminderInstant(due, taskTime, reminderOffset);
    if (reminderOffset === undefined || !reminderAt || Date.parse(reminderAt) <= Date.now()) {
     error.setText('Choose a reminder time in the future.');
     return;
    }
    apply({ taskTime, reminderOffset, reminderAt });
   } else {
    const selected = localReminderInstant(date.value, time.value);
    if (!selected || Date.parse(selected) <= Date.now()) {
     error.setText('Choose a valid time in the future.');
     return;
    }
    apply({ reminderAt: selected, reminderOffset: null });
   }
   this.close();
  };
 }

 onClose(): void { this.contentEl.empty(); }
}
