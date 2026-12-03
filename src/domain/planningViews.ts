import { localDate, STATUS_LABELS, TASK_STATUSES, selectTasks } from './task.ts';
import type { Task, TaskStatus } from './task';

export const PLANNER_LAYOUTS = ['list', 'board', 'calendar'] as const;
export type PlannerLayout = typeof PLANNER_LAYOUTS[number];

export function olderOverdueCutoff(today: string, days: number): string {
 const date = new Date(today + 'T12:00:00');
 date.setDate(date.getDate() - days);
 return localDate(date);
}

export interface PlanningGroup { status: TaskStatus; title: string; tasks: Task[] }
export function planningTasks(tasks: Task[], scope: string, listPath: string | undefined, today: string, showCompleted: boolean): Task[] {
 const active = selectTasks(tasks, scope, listPath, today);
 if (!showCompleted) return scope === 'done' ? [] : active;
 if (scope === 'done') return active;
 const completed = tasks.filter(task => task.status === 'done');
 const visible = new Set(selectTasks(completed.map(task => ({ ...task, status: 'open' })), scope, listPath, today)
  .map(task => task.path));
 return [...active, ...completed.filter(task => visible.has(task.path))];
}
export function boardGroups(tasks: Task[]): PlanningGroup[] {
 const groups: Record<TaskStatus, Task[]> = { open: [], 'in-progress': [], done: [] };
 for (const task of tasks) groups[task.status].push(task);
 return TASK_STATUSES.map(status => ({ status, title: STATUS_LABELS[status], tasks: groups[status] }));
}
