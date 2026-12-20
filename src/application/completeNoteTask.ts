import { restorableOccurrence } from '../domain/task.ts';
import type { Task, TaskStore } from '../domain/task';
import type { TaskDocument } from '../domain/taskDocument';

export interface TaskEditor {
 prepareTask(task: Task): Promise<boolean>;
 acceptTask(document: TaskDocument): void;
}

export async function undoLastCompletion(store: Pick<TaskStore, 'readDocument' | 'undoOccurrence'>, task: Task): Promise<TaskDocument> {
 const expected = restorableOccurrence(task);
 if (!expected || !store.undoOccurrence) throw Error('There is no matching occurrence to undo.');
 const document = await store.readDocument(task);
 const current = restorableOccurrence(document.task);
 if (document.task.id !== task.id || !current || current.completedAt !== expected.completedAt ||
     current.plannedFor !== expected.plannedFor || current.undoState !== expected.undoState ||
     current.previousPlan !== expected.previousPlan || current.previousStatus !== expected.previousStatus) {
  throw Error('The task schedule changed. Reopen the task menu.');
 }
 // The store then compares these exact bytes with what Vault.process actually sees.
 return store.undoOccurrence(document);
}

export async function completeNoteTask(
 store: Pick<TaskStore, 'setTaskStatus'>,
 task: Task,
 editors: () => TaskEditor[],
): Promise<void> {
 for (const editor of editors()) {
  if (!await editor.prepareTask(task)) throw Error('Resolve the pending task edit before continuing.');
 }
 const saved = await store.setTaskStatus(task, 'done');
 for (const editor of editors()) editor.acceptTask(saved);
}
