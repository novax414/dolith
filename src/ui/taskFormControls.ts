import { Scope } from 'obsidian';
import type { App } from 'obsidian';
import type { TaskStore } from '../domain/task';
import { dateActions } from './DatePickerModal';
import { RepeatModal } from './RepeatModal';
import { SelectionModal } from './SelectionModal';
import type { TaskFormControls } from './TaskForm';

export const KEEP_ADDING_KEY = 'obsidian-todo.keep-adding.v1';

export function taskFormControls(app: App, store: TaskStore, suggestDates?: () => boolean, inline = true): TaskFormControls {
 return {
  suggestDates,
  bindAddShortcut: inline ? (input, save) => bindQuickAddShortcut(app, input, save) : undefined,
  keepAdding: () => app.loadLocalStorage(KEEP_ADDING_KEY) === true,
  pickRepeat: (request, anchor) => new RepeatModal(app, request).openNear(anchor),
  dateActions: (event, value, change, planning, options) => dateActions(app, event, value, change, planning, options),
  pickSelection: (request, anchor) => new SelectionModal(app, request, store).openNear(anchor),
 };
}

function bindQuickAddShortcut(app: App, input: HTMLInputElement, save: (event: KeyboardEvent) => boolean): () => void {
 // Inline views have no modal scope, so a host command can consume the shortcut
 // on window capture, before the React input sees it. Own it only while typing here.
 const scope = new Scope(app.scope);
 for (const modifiers of [['Ctrl'], ['Meta'], ['Ctrl', 'Meta']] as const) {
  scope.register([...modifiers], 'Enter', event => {
   return event.target === input && save(event) ? false : undefined;
  });
 }
 let active = false;
 const focus = () => { if (!active) { app.keymap.pushScope(scope); active = true; } };
 const blur = () => { if (active) { app.keymap.popScope(scope); active = false; } };
 input.addEventListener('focus', focus);
 input.addEventListener('blur', blur);
 if (input.ownerDocument.activeElement === input) focus();
 return () => {
  blur();
  input.removeEventListener('focus', focus);
  input.removeEventListener('blur', blur);
 };
}
