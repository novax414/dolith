import { groupTasks, selectTasks } from '../domain/task.ts';
import type { Snapshot, Task, TaskGroup } from '../domain/task.ts';
import { planningTasks } from '../domain/planningViews.ts';
import type { PlannerLayout } from '../domain/planningViews.ts';
import { orderTasks } from '../domain/taskSearch.ts';
import type { SortDirection, TaskOrder } from '../domain/taskSearch.ts';
import { orderByKeys } from '../domain/manualOrder.ts';

type Ordering = {
 order: TaskOrder | 'manual';
 direction: SortDirection;
 manualOrder?: readonly string[];
 manualKey: (task: Task) => string;
};

function ordered(tasks: Task[], { order, direction, manualOrder, manualKey }: Ordering): Task[] {
 return order === 'manual' ? orderByKeys(orderTasks(tasks, 'date', direction), manualOrder ?? [], manualKey) :
  orderTasks(tasks, order, direction);
}

type Projection = Ordering & {
 scope: string;
 filterScope: string;
 listPath?: string;
 missing: boolean;
 today: string;
 layout: PlannerLayout;
};

export function projectPlannerTasks(tasks: Task[], projection: Projection, showCompleted: boolean): Task[] {
 const { layout, order, direction, scope, filterScope, listPath, missing, today, manualOrder, manualKey } = projection;
 if (layout === 'list') return [];
 const dated = orderTasks(planningTasks(missing ? [] : tasks, filterScope, listPath, today, showCompleted || scope === 'done'),
  layout === 'calendar' || order === 'manual' ? 'date' : order, layout === 'calendar' ? 'asc' : direction);
 return order === 'manual' ? orderByKeys(dated, manualOrder ?? [], manualKey) : dated;
}

type Search = (query: string, order: TaskOrder, direction: SortDirection, status?: Task['status']) => Task[];
export function projectTaskGroups(snapshot: Snapshot, projection: Projection, rescheduling: boolean,
 search: Search | undefined, query: string, status: 'any' | Task['status']): TaskGroup[] {
 const { scope, filterScope, listPath, missing, today, layout, order, direction } = projection;
 if (layout !== 'list' && scope !== 'today' && !rescheduling) return [];
 if (search && query.trim()) {
  return groupTasks(search(query, order === 'manual' ? 'date' : order, direction, status === 'any' ? undefined : status), scope, today);
 }
 const tasks = search ? snapshot.tasks.filter(task => task.status === status) :
  missing ? [] : selectTasks(snapshot.tasks, filterScope, listPath, today);
 return groupTasks(tasks, scope, today).map(group => ({ ...group, tasks: ordered(group.tasks, projection) }));
}

export function pageTaskGroups(groups: readonly TaskGroup[], requestedIndex: number, canPage: boolean, pageSize: number) {
 const taskCount = groups.reduce((count, group) => count + group.tasks.length, 0);
 const paged = canPage && taskCount > pageSize;
 const lastPage = Math.max(0, Math.ceil(taskCount / pageSize) - 1);
 const pageIndex = Math.min(requestedIndex, lastPage);
 const pageStart = pageIndex * pageSize;
 const pageEnd = Math.min(pageStart + pageSize, taskCount);
 let groupStart = 0;
 const displayedGroups = groups.flatMap(group => {
  const count = group.tasks.length;
  const start = groupStart;
  groupStart += count;
  if (!count || paged && (groupStart <= pageStart || start >= pageEnd)) return [];
  return [{ ...group, count, tasks: paged ? group.tasks.slice(Math.max(0, pageStart - start), pageEnd - start) : group.tasks }];
 });
 return { taskCount, paged, lastPage, pageIndex, pageStart, pageEnd, displayedGroups };
}
