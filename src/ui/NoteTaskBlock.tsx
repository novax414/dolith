import { MarkdownRenderChild, Notice, setIcon, TFile } from 'obsidian';
import type { App, Editor } from 'obsidian';
import { createRoot } from 'react-dom/client';
import { embeddedTasksBase, isMarkdownBody } from '../domain/noteTaskContext';
import type { TasksBase } from '../domain/noteTaskContext';
import { DAY_SCOPE } from '../domain/task';
import type { Task, TaskStore } from '../domain/task';
import { DATE_LOCALE } from './dateLocale';
import { generatedBlockRange, noteTaskScope, taskListBlock } from '../domain/noteTaskBlock';
import { EmbeddedTaskList } from './EmbeddedTaskList';
import { completeNoteTask } from '../application/completeNoteTask';
import type { TaskEditor } from '../application/completeNoteTask';
import { NativeActions } from './NativeActions';
import { taskFormControls } from './taskFormControls';
import { registerTouchMenus } from './touchMenus';
import { PluginModal } from './PluginModal';

export function scopeForNote(app: App, kind: TasksBase, file: TFile): string | undefined {
 if (app.vault.getAbstractFileByPath(file.path) !== file) return;
 const property: unknown = app.metadataCache.getFileCache(file)?.frontmatter?.todoDay;
 return noteTaskScope(kind, file.path, file.basename, property);
}

export class NoteTaskBlock extends MarkdownRenderChild {
 constructor(element: HTMLElement, private kind: TasksBase, private file: TFile, private app: App,
  private store: TaskStore, private openTasks: (scope: string, task?: Task) => Promise<void>,
  private editors: () => (TaskEditor & { removeTask(task: Task): void })[], private suggestDates?: () => boolean) {
  super(element);
 }

 onload(): void {
  const root = createRoot(this.containerEl);
  const actions = new NativeActions(this.app, this.store);
  let closeMenu: (() => void) | undefined;
  this.register(() => root.unmount());
  this.register(registerTouchMenus(this.containerEl));
  this.register(() => closeMenu?.());
  root.render(<EmbeddedTaskList kind={this.kind} store={this.store}
   getScope={() => scopeForNote(this.app, this.kind, this.file)} open={this.openTasks}
   controls={taskFormControls(this.app, this.store, this.suggestDates)}
   showTaskMenu={(event, task, handlers) => { closeMenu = actions.task(event, task, handlers); }}
   prepareTask={async task => {
    for (const editor of this.editors()) if (!await editor.prepareTask(task)) return false;
    return true;
   }}
   acceptTask={document => { for (const editor of this.editors()) editor.acceptTask(document); }}
   removeTask={task => { for (const editor of this.editors()) editor.removeTask(task); }}
   complete={task => completeNoteTask(this.store, task, this.editors)} />);
 }
}

function earlierTable(source: string, kind: TasksBase) {
 return generatedBlockRange(source, embeddedTasksBase(kind)) ??
  generatedBlockRange(source, embeddedTasksBase(kind, true));
}

const noteDate = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'medium' });

export class InsertTaskListModal extends PluginModal {
 constructor(app: App, private note: TFile, private noteEditor: Editor, private isCurrentEditor: () => boolean) {
  super(app);
 }

 onOpen(): void {
  this.setTitle('Insert task list');
  this.contentEl.addClass('obsidian-todo-ui', 'todo-insert-task-list');
  const source = this.noteEditor.getValue();
  for (const kind of ['related', 'day'] as const) {
   const row = this.contentEl.createDiv('todo-insert-choice');
   const existing = generatedBlockRange(source, taskListBlock(kind));
   const title = kind === 'related' ? 'Linked to this note' : 'Scheduled for this date';
   const insert = row.createEl('button', { cls: 'todo-insert-option', attr: { type: 'button' } });
   const icon = insert.createSpan({ cls: 'todo-insert-icon', attr: { 'aria-hidden': 'true' } });
   setIcon(icon, kind === 'day' ? 'calendar' : 'link');
   const content = insert.createSpan();
   content.createSpan({ text: title });
   const day = kind === 'day' && scopeForNote(this.app, kind, this.note)?.slice(DAY_SCOPE.length);
   if (existing) content.createEl('small', { text: 'Already added' });
   else if (day) content.createEl('small', { text: noteDate.format(new Date(day + 'T12:00:00')) });
   else if (kind === 'day') content.createEl('small', { text: 'For a dated note or daily note template' });
   insert.disabled = !!existing;
   insert.onclick = () => this.apply(kind, false);
   if (!existing && earlierTable(source, kind)) {
    const replace = row.createEl('button', { text: 'Replace task table', cls: 'todo-quiet-button todo-insert-replace', attr: {
     type: 'button', 'aria-label': 'Replace task table: ' + title,
    } });
    replace.onclick = () => this.apply(kind, true);
   }
  }
 }

 private apply(kind: TasksBase, replace: boolean): void {
  if (!this.isCurrentEditor() || !scopeForNote(this.app, 'related', this.note)) {
   new Notice('The original note is no longer open in this editor.');
   this.close();
   return;
  }
  const editor = this.noteEditor;
  const source = editor.getValue();
  const block = taskListBlock(kind);
  if (generatedBlockRange(source, block)) { this.close(); return; }
  if (replace) {
   const range = earlierTable(source, kind);
   if (!range) { new Notice('The task table changed. Reopen the insertion dialog.'); return; }
   editor.replaceRange(block, editor.offsetToPos(range.start), editor.offsetToPos(range.end));
  } else {
   if (!isMarkdownBody(source)) { new Notice('Close the open Markdown block before inserting a task list.'); return; }
   const end = editor.offsetToPos(source.length);
   const separator = !source || /\n\s*\n$/u.test(source) ? '' : source.endsWith('\n') ? '\n' : '\n\n';
   editor.replaceRange(separator + block + '\n', end);
  }
  this.close();
 }

 onClose(): void { this.contentEl.empty(); }
}
