import type { App } from 'obsidian';
import type { TaskStore } from '../domain/task';
import { dateActions } from './DatePickerModal';
import { RepeatModal } from './RepeatModal';
import { SelectionModal } from './SelectionModal';
import type { TaskFormControls } from './TaskForm';

export function taskFormControls(app: App, store: TaskStore, suggestDates?: () => boolean): TaskFormControls {
 return {
  suggestDates,
  pickRepeat: (request, anchor) => new RepeatModal(app, request).openNear(anchor),
  dateActions: (event, value, change) => dateActions(app, event, value, change),
  pickSelection: (request, anchor) => new SelectionModal(app, request, store).openNear(anchor),
 };
}
