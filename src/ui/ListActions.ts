import { App, Menu, Notice, TFile } from 'obsidian';
import type { ManagedList } from '../domain/listNavigation';
import type { TaskList, TaskStore } from '../domain/task';
import { filenameMatchesTitle } from '../domain/noteFilename';
import { removeSavedSmartList, savedFilters, setSmartListArchived } from '../storage/savedSmartLists';
import { ActionConfirmModal } from './ActionConfirmModal';
import { EditListModal } from './EditListModal';
import { ListFormModal } from './SmartListModal';
import { menuTarget, showMenu } from './showMenu';

type Operation = () => void | Promise<void>;
export type SmartListChanged = (source: string, next?: string) => void;
type MenuAction = { title: string; icon: string; action: Operation };
interface ListOperations {
 archived: boolean;
 edit: Operation;
 setArchived: (archived: boolean) => void | Promise<void>;
 remove: Operation;
 extra?: readonly MenuAction[];
}

export class ListActions {
 constructor(private app: App, private store: TaskStore, private smartChanged: SmartListChanged = () => undefined) {}

 show(event: MouseEvent, target: ManagedList, moves: readonly MenuAction[] = []): void {
  const subject = target.kind === 'note' ? this.noteOperations(target.list) : this.smartOperations(target);
  const menu = new Menu();
  const add = (title: string, icon: string, action: Operation, warning = false) => {
   menu.addItem(item => item.setTitle(title).setIcon(icon).setWarning(warning)
    .onClick(() => { void Promise.resolve().then(action).catch((error: unknown) => new Notice(String(error), 10000)); }));
  };
  add('Edit list', 'pencil', subject.edit);
  add(subject.archived ? 'Restore list' : 'Archive list', subject.archived ? 'archive-restore' : 'archive',
   () => subject.setArchived(!subject.archived));
  for (const move of moves) add(move.title, move.icon, move.action);
  if (subject.extra?.length) {
   menu.addSeparator();
   for (const extra of subject.extra) add(extra.title, extra.icon, extra.action);
  }
  menu.addSeparator();
  add('Remove list…', 'trash-2', subject.remove, true);
  const row = menuTarget(event)?.closest<HTMLElement>('.todo-navigation-list-row');
  if (row) {
   row.classList.add('todo-list-menu-open');
   menu.onHide(() => row.classList.remove('todo-list-menu-open'));
  }
  showMenu(menu, event);
 }

 private noteOperations(list: TaskList): ListOperations {
  const rename = this.store.renameNoteToTitle && !filenameMatchesTitle(list.path, list.title, list.id);
  return {
   archived: !!list.archived,
   edit: async () => { new EditListModal(this.app, this.store, await this.store.readList(list)).open(); },
   setArchived: async archived => {
    const document = await this.store.readList(list);
    if (!!document.list.archived === archived) return;
    await this.store.saveList(document, { title: document.list.title, body: document.body, archived });
   },
   extra: [
    { title: 'Open as Markdown', icon: 'file-text', action: async () => {
     const file = this.app.vault.getAbstractFileByPath(list.path);
     if (!(file instanceof TFile)) throw new Error('The note no longer exists.');
     await this.app.workspace.getLeaf('tab').openFile(file);
    } },
    ...(rename ? [{ title: 'Match filename to title', icon: 'file-pen', action: () => this.store.renameNoteToTitle?.(list) }] : []),
   ],
   remove: async () => {
    const plan = await this.store.prepareListRemoval(list);
    const message = plan.blockers.length ? 'This list has links or unfinished recovery records that require review: ' + plan.blockers.join(', ') + '.' :
     'Move only this list note to the vault trash and remove its membership from ' + plan.members.length + (plan.members.length === 1 ? ' task note' : ' task notes') + '? All tasks, their other lists and descriptions stay. A recovery copy is saved in the data folder before any membership changes.';
    new ActionConfirmModal(this.app, 'Remove "' + plan.document.list.title + '"?', message, 'Remove list', async () => {
     const recovery = await this.store.removeList(plan);
     new Notice('List removed. Recovery copy: ' + recovery, 10000);
     return true;
    }, plan.blockers.length > 0).open();
   },
  };
 }

 private smartOperations(list: Extract<ManagedList, { kind: 'smart' }>): ListOperations {
  const { source, title, archived } = list;
  return {
   archived,
   edit: async () => {
    const snapshot = await this.store.snapshot();
    if (!savedFilters(this.app).includes(source)) throw new Error('This list changed. Reopen its menu before editing.');
    new ListFormModal(this.app, this.store, snapshot, next => this.smartChanged(source, next), source).open();
   },
   setArchived: value => {
    setSmartListArchived(this.app, source, value);
    this.smartChanged(source, source);
   },
   remove: () => {
    new ActionConfirmModal(this.app, 'Remove "' + title + '"?', 'Only the saved filter will be removed. Your tasks will stay in their lists.', 'Remove list', async () => {
     removeSavedSmartList(this.app, source);
     this.smartChanged(source);
     return true;
    }).open();
   },
  };
 }
}