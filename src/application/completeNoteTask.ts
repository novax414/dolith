import type { Task, TaskStore } from '../domain/task';
import type { TaskDocument } from '../domain/taskDocument';

export interface TaskEditor {
 prepareTask(task: Task): Promise<boolean>;
 acceptTask(document: TaskDocument): void;
}

export interface CompletionReceipt {
 message: string;
 undo: () => Promise<void>;
}

const nextDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export async function completeNoteTask(
 store: Pick<TaskStore, 'setTaskStatus' | 'readDocument' | 'undoOccurrence'>,
 task: Task,
 editors: () => TaskEditor[],
): Promise<CompletionReceipt> {
 const prepare = async (current: Task) => {
  for (const editor of editors()) {
   if (!await editor.prepareTask(current)) throw Error('Resolve the pending task edit before continuing.');
  }
 };
 const recurring = !!task.repeatRule;
 await prepare(task);
 const saved = await store.setTaskStatus(task, 'done');
 for (const editor of editors()) editor.acceptTask(saved);
 const message = recurring && saved.task.due
  ? 'Occurrence completed · Next: ' + nextDate.format(new Date(saved.task.due + 'T12:00:00'))
  : 'Task completed';

 return {
  message,
  undo: async () => {
   await prepare(saved.task);
   const current = (await store.readDocument(saved.task)).task;
   if (current.status !== saved.task.status || current.completedAt !== saved.task.completedAt) {
    throw Error('The completion changed. Open the task to review it.');
   }
   const restored = recurring && store.undoOccurrence
    ? await store.undoOccurrence(saved)
    : await store.setTaskStatus(saved.task, task.status);
   for (const editor of editors()) editor.acceptTask(restored);
  },
 };
}
