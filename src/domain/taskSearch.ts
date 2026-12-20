import type { Snapshot, Task } from './task';

export const TASK_ORDERS = ['date', 'title', 'important', 'created', 'completed'] as const;
export type TaskOrder = typeof TASK_ORDERS[number];
export type SortDirection = 'asc' | 'desc';

export function searchable(text: string): string {
 return text.normalize('NFD').replace(/\p{Mark}/gu, '').toLocaleLowerCase();
}

export function indexSearch(snapshot: Snapshot): (query: string, order?: TaskOrder, direction?: SortDirection, status?: Task['status']) => Task[] {
 const listNames = new Map(snapshot.lists.map(list => [list.path, list.title]));
 const rows = snapshot.tasks.map(task => ({
  task,
  title: searchable(task.title),
  details: searchable([...task.lists.map(path => listNames.get(path) ?? path),
   snapshot.searchBodies?.get(task.path) ?? ''].join('\n')),
 }));
 return (query, order, direction, status) => {
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const titles: Task[] = [];
  const other: Task[] = [];
  for (const { task, title, details } of rows) {
   if (status && task.status !== status) continue;
   if (terms.every(term => title.includes(term))) titles.push(task);
   else if (terms.every(term => title.includes(term) || details.includes(term))) other.push(task);
  }
  return order ? [...orderTasks(titles, order, direction), ...orderTasks(other, order, direction)] : [...titles, ...other];
 };
}

export function orderTasks(tasks: readonly Task[], order: TaskOrder, direction: SortDirection = 'asc'): Task[] {
 const sign = direction === 'asc' ? 1 : -1;
 return [...tasks].sort((a, b) => {
  const titlePath = () => a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
  const dateDifference = () => a.due && b.due ? (a.due < b.due ? -1 : a.due === b.due ? 0 : 1) : 0;
  if (order === 'title') return sign * a.title.localeCompare(b.title) || Number(!a.due) - Number(!b.due) ||
   dateDifference() || a.path.localeCompare(b.path);
  if (order === 'created' || order === 'completed') {
   const field = order === 'created' ? 'createdAt' : 'completedAt';
   const left = a[field];
   const right = b[field];
   return Number(!left) - Number(!right) || (left && right ? sign * left.localeCompare(right) : 0) ||
    titlePath();
  }
  if (order === 'date' && !a.due && !b.due) {
   const creation = Number(!!a.createdAt) - Number(!!b.createdAt) ||
    (a.createdAt && b.createdAt ? a.createdAt.localeCompare(b.createdAt) : 0);
   return creation || titlePath();
  }
  const importance = order === 'important' ? sign * (Number(!!b.important) - Number(!!a.important)) : 0;
  const dated = Number(!a.due) - Number(!b.due);
  if (importance || dated) return importance || dated;
  const date = dateDifference() || (a.due && a.due === b.due
   ? (a.taskTime?.value ?? '').localeCompare(b.taskTime?.value ?? '') : 0);
  return (order === 'date' ? sign * date : date) || titlePath();
 });
}
