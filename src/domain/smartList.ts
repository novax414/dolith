import type { Task } from './task';
import { isDate } from './taskDates.ts';
import { searchable } from './taskSearch.ts';

export const SMART_PREFIX = 'smart:';
const dates = ['today', 'tomorrow', 'past', 'future', 'none'];
export const filters = {
 name: [], text: [], list: [], status: ['open', 'in-progress'],
 due: dates, planned: dates, important: ['yes', 'no'], recurring: ['yes', 'no'],
};
export type SmartList = Partial<Record<keyof typeof filters, string>> & { name: string };

/** A single portable definition for sidebar views and Markdown blocks. */
export function parseSmartList(source: string): SmartList | undefined {
 if (source.length > 2048) return;
 const result: Partial<SmartList> = {};
 for (const line of source.trim().split(/\r?\n/)) {
  const match = /^([a-z]+):\s*(.+)$/u.exec(line);
  const key = match?.[1];
  const value = match?.[2]?.trim();
  if (!key || !value || !Object.prototype.hasOwnProperty.call(filters, key) || Object.prototype.hasOwnProperty.call(result, key)) return;
  const field = key as keyof typeof filters;
  const choices: readonly string[] = filters[field];
  if (choices.length && !choices.includes(value) && !((key === 'due' || key === 'planned') && isDate(value))) return;
  result[field] = value;
 }
 if (!result.name || result.name.length > 80 || Object.keys(result).length < 2) return;
 return { ...result, name: result.name };
}

/** Update the List reference without changing the saved filter's other clauses. */
export function renameSmartListSource(source: string, oldPath: string, newPath: string): string {
 const list = parseSmartList(source)?.list;
 if (!list || (list !== oldPath && !list.startsWith(oldPath + '/'))) return source;
 const target = newPath + list.slice(oldPath.length);
 if (/[\r\n]/u.test(target)) return source;
 const next = source.replace(/^list:[^\S\r\n]*[^\r\n]+/mu, () => 'list: ' + target);
 return parseSmartList(next)?.list === target ? next : source;
}

export function smartScope(scope: string): SmartList | undefined {
 return scope.startsWith(SMART_PREFIX) ? parseSmartList(scope.slice(SMART_PREFIX.length)) : undefined;
}

export function smartPredicate(filter: SmartList, today: string, tomorrow: string) {
 const text = searchable(filter.text ?? '');
 function matches(rule?: string, date?: string): boolean {
  if (!rule) return true;
  if (rule === 'none') return !date;
  if (!date) return false;
  if (rule === 'past') return date < today;
  if (rule === 'future') return date > today;
  return date === (rule === 'today' ? today : rule === 'tomorrow' ? tomorrow : rule);
 }
 return (task: Task): boolean => task.status !== 'done' &&
  (!filter.status || task.status === filter.status) &&
  (!filter.important || !!task.important === (filter.important === 'yes')) &&
  (!filter.recurring || !!task.repeatRule === (filter.recurring === 'yes')) &&
  (!filter.list || task.lists.includes(filter.list)) &&
  matches(filter.due, task.due) && matches(filter.planned, task.todoPlanned) &&
  (!text || searchable(task.title).includes(text));
}

export function smartCount(tasks: readonly Task[], filter: SmartList, today: string, tomorrow: string): number {
 const matches = smartPredicate(filter, today, tomorrow);
 let count = 0;
 for (const task of tasks) if (matches(task)) count++;
 return count;
}
