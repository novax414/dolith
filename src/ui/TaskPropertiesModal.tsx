import type { App } from 'obsidian';
import type { Snapshot, TaskStore } from '../domain/task';
import type { TaskDocument, TaskEdit } from '../domain/taskDocument';
import { SelectionModal } from './SelectionModal';

export function openTaskLists(app: App, document: TaskDocument, snapshot: Snapshot, save: (edit: TaskEdit) => Promise<boolean>,
 store: Pick<TaskStore, 'watchRenames'>, anchor?: HTMLElement): void {
 const selected = document.task.lists;
 const choices = snapshot.lists
  .filter(list => !list.archived || selected.includes(list.path))
  .map(list => ({ ...list, context: list.archived ? 'Archived' : undefined }));
 new SelectionModal(app, {
  title: 'Choose lists',
  listIcons: true,
  selected,
  choices,
  apply: lists => save({ ...document.task, body: document.body, lists }),
 }, store).openNear(anchor);
}
