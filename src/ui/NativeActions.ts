import { openDatePicker } from './DatePickerModal';
import type { TaskDocument } from '../domain/taskDocument';
import { showMenu } from './showMenu';
import { App, Menu, Notice, TFile } from 'obsidian';
import type { Task, TaskList, TaskStore, TaskStatus } from '../domain/task';
import { localDate, STATUS_LABELS, TASK_STATUSES } from '../domain/task';
import type { TaskEdit } from '../domain/taskDocument';
import { ActionConfirmModal } from './ActionConfirmModal';
import { EditListModal } from './EditListModal';
import { openTaskLists } from './TaskPropertiesModal';
import { filenameMatchesTitle } from '../domain/noteFilename';
export interface TaskActionHandlers {
 status?: (value: TaskStatus) => Promise<void>;
 reschedule?: (due?: string) => Promise<boolean>;
 complete?: () => Promise<void>;
 prepare: () => Promise<boolean>; accept: (document: TaskDocument) => void;
 edit: () => void; important: (value: boolean) => Promise<void>;
 run: (operation: () => Promise<unknown>) => Promise<boolean>;
 changed: (deleted: boolean) => Promise<void>;
 extras?: { title: string; icon?: string; action: () => void }[];
}
export type ShowTaskMenu = (event: MouseEvent, task: Task, handlers: TaskActionHandlers) => void;
const activeTaskMenus = new WeakMap<Document, Menu>();
export const TASK_TRASH_CONFIRMATION_KEY = 'obsidian-todo.skip-task-trash-confirmation';

export class NativeActions {
 constructor(private app: App, private store: TaskStore) {}
 private async openNote(path: string): Promise<void> {
  const file = this.app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) throw new Error('The note no longer exists.');
  await this.app.workspace.getLeaf('tab').openFile(file);
 }
 private notify(action: () => Promise<unknown>): void { void action().catch((error: unknown) => new Notice(String(error), 10000)); }
 private matchFilename(note: Task | TaskList, prepare?: () => Promise<boolean>): void {
  this.notify(async () => {
   if (prepare && !await prepare()) throw new Error('Save the open task edits before renaming the file.');
   await this.store.renameNoteToTitle?.(note);
  });
 }
 list(event: MouseEvent, list: TaskList, reorder: { title: string; icon: string; action: () => void }[] = []): void {
  const menu = new Menu();
  menu.addItem(item => item.setTitle('Edit list').setIcon('pencil').onClick(() => this.notify(async () => { new EditListModal(this.app, this.store, await this.store.readList(list)).open(); })));
  menu.addItem(item => item.setTitle('Open as Markdown').setIcon('file-text').onClick(() => this.notify(() => this.openNote(list.path))));
  if (this.store.renameNoteToTitle && !filenameMatchesTitle(list.path, list.title, list.id)) {
   menu.addItem(item => item.setTitle('Match filename to title').setIcon('file-pen').onClick(() => this.matchFilename(list)));
  }
  menu.addItem(item => item.setTitle(list.archived ? 'Restore list' : 'Archive list').setIcon(list.archived ? 'archive-restore' : 'archive').onClick(() => this.notify(async () => {
   const document = await this.store.readList(list); await this.store.saveList(document, { title: document.list.title, body: document.body, archived: !list.archived });
  })));
  for (const item of reorder) menu.addItem(entry => entry.setTitle(item.title).setIcon(item.icon).onClick(item.action));
  menu.addSeparator();
  menu.addItem(item => item.setTitle('Remove list…').setIcon('trash-2').setWarning(true).onClick(() => this.notify(async () => {
   const plan = await this.store.prepareListRemoval(list);
   const message = plan.blockers.length ? 'This list has links or unfinished recovery records that require review: ' + plan.blockers.join(', ') + '.' : 'Move only this list note to the vault trash and remove its membership from ' + plan.members.length + (plan.members.length === 1 ? ' task note' : ' task notes') + '? All tasks, their other lists and descriptions stay. A recovery copy is saved in the data folder before any membership changes.';
   new ActionConfirmModal(this.app, 'Remove “' + plan.document.list.title + '”?', message, 'Remove list', async () => { const recovery = await this.store.removeList(plan); new Notice('List removed. Recovery copy: ' + recovery, 10000); return true; }, plan.blockers.length > 0).open();
  })));
  const target = event.target as Node | null;
  const doc = target?.ownerDocument;
  const win = doc?.defaultView;
  const row = win && target instanceof win.Element
   ? target.closest<HTMLElement>('.todo-navigation-list-row')
   : undefined;
  if (row) {
   row.classList.add('todo-list-menu-open');
   menu.onHide(() => row.classList.remove('todo-list-menu-open'));
  }
  showMenu(menu, event);
 }
 drafts(event: MouseEvent, drafts: { title: string; open: () => void }[]): void {
  const menu = new Menu(); for (const draft of drafts) menu.addItem(item => item.setTitle(draft.title).setIcon('file-pen').onClick(draft.open)); showMenu(menu, event);
 }
 task(event: MouseEvent, task: Task, handlers: TaskActionHandlers): () => void {
  const target = event.target as Node | null;
  const win = target?.ownerDocument?.defaultView;
  const anchor = win && target instanceof win.Element
   ? target.closest<HTMLElement>('.todo-detail-toolbar button, .todo-task, .todo-planner-task') ?? undefined
   : undefined;
  const doc = target?.ownerDocument;
  if (doc) activeTaskMenus.get(doc)?.hide();
  const menu = new Menu();
  if (doc) {
   activeTaskMenus.set(doc, menu);
   menu.onHide(() => { if (activeTaskMenus.get(doc) === menu) activeTaskMenus.delete(doc); });
  }
  const action = (title: string, icon: string, callback: (activation: MouseEvent | KeyboardEvent) => void, warning = false) => menu.addItem(item => item.setTitle(title).setIcon(icon).setWarning(warning).onClick(callback));
  const invoke = (kind: 'complete' | 'today' | 'tomorrow' | 'date' | 'clear' | 'lists' | 'trash' | 'important', keyboardFocus = false) => this.notify(async () => {
   if (kind === 'complete' && handlers.complete) { await handlers.complete(); return; }
   const due = new Date();
   if (kind === 'tomorrow') due.setDate(due.getDate() + 1);
   const reschedule = handlers.reschedule;
   if (reschedule) {
    if (kind === 'date') { openDatePicker(this.app, task.due, reschedule, anchor, keyboardFocus); return; }
    if (kind === 'today' || kind === 'tomorrow' || kind === 'clear') {
     await reschedule(kind === 'clear' ? undefined : localDate(due));
     return;
    }
   }
   if (!await handlers.prepare()) return;
   if (kind === 'important') { await handlers.important(!task.important); return; }
   const document = await this.store.readDocument(task);
   const apply = async (edit: TaskEdit) => { const applied = await handlers.run(async () => { handlers.accept(await this.store.saveDocument(document, edit)); }); if (applied) await handlers.changed(false); return applied; };
   if (kind === 'date') {
    openDatePicker(this.app, document.task.due, date => apply({ ...document.task, body: document.body, due: date }), anchor, keyboardFocus);
    return;
   }
   if (kind === 'lists') { openTaskLists(this.app, document, await this.store.snapshot(), apply, this.store, anchor); return; }
   if (kind === 'trash') {
    const trash = async () => {
     const applied = await handlers.run(() => this.store.trashTask(document));
     if (applied) await handlers.changed(true);
     return applied;
    };
    if (this.app.loadLocalStorage(TASK_TRASH_CONFIRMATION_KEY) === true) {
     if (await trash()) new Notice('Task moved to trash.');
     return;
    }
    new ActionConfirmModal(this.app, 'Move “' + document.task.title + '” to trash?',
     'You can restore this task from the vault trash.', 'Move to trash', trash, false,
     () => this.app.saveLocalStorage(TASK_TRASH_CONFIRMATION_KEY, true)).open();
    return;
   }
   if (kind === 'complete') { if (await handlers.run(async () => { handlers.accept(await this.store.setCompleted(document.task, task.status !== 'done')); })) await handlers.changed(false); return; }
   await apply({ ...document.task, body: document.body, due: kind === 'clear' ? undefined : localDate(due) });
  });
  action('Edit task', 'pencil', handlers.edit);
  action(task.status === 'done' ? 'Restore task' : task.repeatRule ? 'Complete occurrence' : 'Complete task', task.status === 'done' ? 'rotate-ccw' : 'check', () => invoke('complete'));
  const setStatus = handlers.status;
  if (setStatus) for (const value of TASK_STATUSES) {
   if (value === task.status || value === 'done' || (task.status === 'done' && value === 'open')) continue;
   action('Move to ' + STATUS_LABELS[value], value === 'in-progress' ? 'circle-dashed' : 'circle', () => this.notify(() => setStatus(value)));
  }
  action(task.important ? 'Remove Important' : 'Mark Important', 'star', () => invoke('important'));
  menu.addSeparator();
  action('Due today', 'calendar-check', () => invoke('today')); action('Due tomorrow', 'calendar-plus', () => invoke('tomorrow')); action('Choose date…', 'calendar', activation => invoke('date', activation?.detail === 0));
  if (task.due && !task.repeatRule) action('Remove due date', 'calendar-x', () => invoke('clear'));
  action('Choose lists…', 'list', () => invoke('lists'));
  menu.addSeparator(); action('Open as Markdown', 'file-text', () => this.notify(async () => { await handlers.prepare(); await this.openNote(task.path); }));
  if (this.store.renameNoteToTitle && !filenameMatchesTitle(task.path, task.title, task.id)) {
   action('Match filename to title', 'file-pen', () => this.matchFilename(task, handlers.prepare));
  }
  for (const extra of handlers.extras || []) action(extra.title, extra.icon ?? 'file-pen', extra.action);
  menu.addSeparator(); action('Move to trash…', 'trash-2', () => invoke('trash'), true);
  showMenu(menu, event);
  return () => { if (doc && activeTaskMenus.get(doc) === menu) menu.hide(); };
 }
}
