import { DAY_SCOPE, NOTE_SCOPE } from './task.ts';
import type { NewTask, Snapshot } from './task';
import { dailyNoteDate, isMarkdownBody } from './noteTaskContext.ts';
import type { TasksBase } from './noteTaskContext';

export const TASK_LIST_BLOCK = 'todo-task-list';

export function taskListKind(source: string): TasksBase | undefined {
 const value = source.trim();
 return value === 'day' || value === 'related' ? value : undefined;
}

export function taskListBlock(kind: TasksBase): string {
 return ['```' + TASK_LIST_BLOCK, kind, '```'].join('\n');
}

export function noteTaskScope(kind: TasksBase, path: string, basename: string, property: unknown): string | undefined {
 if (kind === 'related') return NOTE_SCOPE + path;
 const day = dailyNoteDate(property, basename);
 return day ? DAY_SCOPE + day : undefined;
}

export function noteTaskDefaults(scope: string, lists: Snapshot['lists']): Pick<NewTask, 'due' | 'lists' | 'related'> {
 if (scope.startsWith(DAY_SCOPE)) return { due: scope.slice(DAY_SCOPE.length), lists: [], related: [] };
 const path = scope.slice(NOTE_SCOPE.length);
 return lists.some(list => list.path === path && !list.archived)
  ? { lists: [path], related: [] }
  : { lists: [], related: [path] };
}

/** Match a complete, top-level generated block, including CRLF notes. */
export function generatedBlockRange(source: string, block: string): { start: number; end: number } | undefined {
 const newline = source.includes('\r\n') ? '\r\n' : '\n';
 const text = block.replaceAll('\n', newline);
 let start = source.indexOf(text);
 while (start >= 0) {
  const end = start + text.length;
  if ((start === 0 || source[start - 1] === '\n') &&
      (end === source.length || source.startsWith(newline, end)) &&
      isMarkdownBody(source.slice(0, start))) return { start, end };
  start = source.indexOf(text, end);
 }
 return undefined;
}
