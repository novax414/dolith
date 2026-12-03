import { dueChangeError, isDate } from '../domain/task.ts';
import type { Task, TaskStore } from '../domain/task';
import type { TaskDocument } from '../domain/taskDocument';

export interface DateMove {
 task: Task;
 previousDue?: string;
}
export interface DateMoveResult {
 moved: DateMove[];
 unchanged: number;
 failures: { task: Task; message: string }[];
}

interface DateMoveEntry {
 task: Task;
 due?: string;
}
type Editor = {
 prepare: (task: Task) => Promise<boolean>;
 accept: (document: TaskDocument) => void;
};

export async function applyDateMoves(
 store: Pick<TaskStore, 'readDocument' | 'saveDocument'>,
 editor: Editor,
 entries: readonly DateMoveEntry[],
): Promise<DateMoveResult> {
 const result: DateMoveResult = { moved: [], unchanged: 0, failures: [] };
 for (const { task, due } of entries) {
  try {
   if (due !== undefined && !isDate(due)) throw Error('Choose a valid date.');
   if (!await editor.prepare(task)) throw Error('Save pending edits before moving this task.');
   const saved = await store.readDocument(task);
   const current = saved.task;
   if (current.status === 'done' || current.due !== task.due ||
    JSON.stringify(current.repeatRule) !== JSON.stringify(task.repeatRule) ||
    JSON.stringify(current.occurrences) !== JSON.stringify(task.occurrences)) {
    throw Error('The task schedule changed. Review the current date before trying again.');
   }
   if (current.due === due) {
    result.unchanged++;
    continue;
   }
   const error = dueChangeError(current, due);
   if (error) throw Error(error);
   const updated = await store.saveDocument(saved, { ...current, body: saved.body, due });
   result.moved.push({ task: updated.task, previousDue: current.due });
   editor.accept(updated);
  } catch (error) {
   result.failures.push({ task, message: error instanceof Error ? error.message : String(error) });
  }
 }
 return result;
}
