import { smartScope, smartPredicate } from './smartList.ts';
import { isDate, readTaskDateTime } from './taskDates.ts';
import { readTaskTime } from './reminderTime.ts';
import { readManagedReminder } from './managedReminder.ts';
import type { TaskTime } from './reminderTime';
export { isDate } from './taskDates.ts';
import type { ListAppearance } from './listAppearance';
import { readOccurrences, readRepeat } from './recurrence.ts';
import type { Occurrence, RepeatRule } from './recurrence';
export const TASK_STATUSES = ['open', 'in-progress', 'done'] as const;
export type TaskStatus = typeof TASK_STATUSES[number];
export const STATUS_LABELS: Record<TaskStatus, string> = { open: 'To do', 'in-progress': 'In progress', done: 'Done' };
export function isTaskStatus(value: unknown): value is TaskStatus {
 return TASK_STATUSES.some(status => status === value);
}

export interface Task {
	path: string;
	id: string;
	title: string;
	status: TaskStatus;

 todoPlanned?: string;
 due?: string;
	createdAt?: string;
	completedAt?: string;
	reminderAt?: string;
	reminderHandled?: boolean;
	reminderNeedsSync?: boolean;
	reminderOffset?: number;
	taskTime?: TaskTime;
	repeatRule?: RepeatRule;
	occurrences?: Occurrence[];
	important?: boolean;
	lists: string[];
	related: string[];
}
export interface TaskList extends ListAppearance { path: string; title: string; archived?: boolean; id?: string }
export interface Snapshot { tasks: Task[]; lists: TaskList[]; notes: TaskList[]; issues: string[]; recoveries?: TaskList[]; syncConflicts?: TaskList[]; searchBodies?: ReadonlyMap<string, string> }
export interface NewTask { title: string; status?: 'open' | 'in-progress'; todoPlanned?: string; due?: string; reminderAt?: string; reminderOffset?: number; taskTime?: TaskTime; repeatRule?: RepeatRule; important?: boolean; lists: string[]; related: string[] }
export type TaskScope = string;

export const NOTE_SCOPE = 'note:';
export const DAY_SCOPE = 'day:';

// Versioned comparison covers the schedule undo affects; unrelated Markdown edits are preserved.
export function occurrenceUndoState(task: Pick<Task, 'status' | 'due' | 'repeatRule' | 'todoPlanned' | 'taskTime' | 'reminderOffset' | 'completedAt'>): string {
 return JSON.stringify([1, task.status, task.due, task.repeatRule, task.todoPlanned, null, task.taskTime, task.reminderOffset, task.completedAt]);
}

export function restorableOccurrence(task: Task): Occurrence | undefined {
 const last = task.occurrences?.at(-1);
 return task.status === 'open' && task.repeatRule && task.due === last?.nextDue &&
  last?.undoState === occurrenceUndoState(task) ? last : undefined;
}

export function dueChangeError(task: Pick<Task, 'due' | 'repeatRule' | 'occurrences'>, due?: string): string | undefined {
 if (task.repeatRule && !due) return 'Remove the repeat rule before clearing the due date.';
 if (task.repeatRule && due !== task.due && task.occurrences?.some(entry => entry.plannedFor === due)) {
  return 'A completed occurrence already exists on that date.';
 }
 return undefined;
}

export function cleanTitle(title: string): string {
	const value = title.trim();
	if (!value || value.length > 180 || /[\r\n]/.test(value)) {
		throw new Error('Enter a title between 1 and 180 characters on one line.');
	}
	return value;
}
export function readTask(path: string, data: Record<string, unknown>): Task {
	if (data.type !== 'todo-task' || typeof data.id !== 'string' || !data.id ||
		!isTaskStatus(data.status) || typeof data.title !== 'string') {
		throw new Error('Invalid task properties.');
	}
	if (data.todoPlanned != null && !isDate(data.todoPlanned)) throw new Error('Invalid planned date.');
 if (data.due !== undefined && data.due !== null && !isDate(data.due)) throw new Error('Invalid due date.');
	if (data.important !== undefined && typeof data.important !== 'boolean') throw new Error('Invalid Important value.');
	const links = (value: unknown): string[] => {
		if (value === undefined || value === null) return [];
		if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string')) {
			throw new Error('Links must be a list of strings.');
		}
		return value;
	};
 const repeatRule = data.todoRepeat === undefined ? undefined : readRepeat(data.todoRepeat);
 if (repeatRule && !isDate(data.due)) throw new Error('Repeating tasks need a due date.');
 const occurrences = data.todoOccurrences === undefined ? undefined : readOccurrences(data.todoOccurrences);
 const createdAt = readTaskDateTime(data.createdAt);
 const completedAt = readTaskDateTime(data.completedAt);
 const due = isDate(data.due) ? data.due : undefined;
 const taskTime = due ? readTaskTime(data.todoTime, data.todoTimeZone) : undefined;
 const { at: reminderAt, handled: reminderHandled, offset: reminderOffset, changes } = readManagedReminder(data, due, taskTime);
	return { path, id: data.id, title: cleanTitle(data.title), status: data.status,
		...(createdAt ? { createdAt } : {}), ...(completedAt ? { completedAt } : {}), ...(reminderAt ? { reminderAt } : {}), ...(reminderHandled ? { reminderHandled } : {}), ...(changes ? { reminderNeedsSync: true } : {}),
  ...(taskTime ? { taskTime } : {}), ...(reminderOffset !== undefined ? { reminderOffset } : {}),
		...(repeatRule ? { repeatRule } : {}), ...(occurrences ? { occurrences } : {}),
		...(isDate(data.todoPlanned) && { todoPlanned: data.todoPlanned }), important: data.important === true, due, lists: links(data.lists), related: links(data.related) };
}
export function applyCompletion(data: Record<string, unknown>, id: string, completed: boolean, now: string): void {
 applyTaskStatus(data, id, completed ? 'done' : 'open', now);
}
export function applyTaskStatus(data: Record<string, unknown>, id: string, status: TaskStatus, now: string): void {
	if (data.type !== 'todo-task' || data.id !== id || !isTaskStatus(data.status) || !isTaskStatus(status)) {
		throw new Error('The task changed. Refresh before trying again.');
	}
	if (data.recurrence || data.repeat) throw new Error('This task uses a legacy repeat format. Open it as Markdown to review its repeat properties.');
	if (data.status === status) return;
	data.status = status;
	if (status === 'done') data.completedAt = now;
	else delete data.completedAt;
}
export const SMART_VIEWS = ['inbox', 'my-day', 'today', 'upcoming', 'important', 'all', 'recurring', 'done'] as const;
export type SmartView = typeof SMART_VIEWS[number];
export function isSmartView(scope: string): scope is SmartView { return SMART_VIEWS.some(view => view === scope); }
export const VIEW_TITLES: Record<SmartView, string> = { inbox: 'Inbox', 'my-day': 'My Day', today: 'Today', upcoming: 'Upcoming', important: 'Important', all: 'All tasks', recurring: 'Recurring', done: 'Done' };
export function matchesNoteScope(task: Pick<Task, 'related' | 'lists' | 'due'>, scope: TaskScope): boolean {
 if (scope.startsWith(DAY_SCOPE)) return task.due === scope.slice(DAY_SCOPE.length);
 if (!scope.startsWith(NOTE_SCOPE)) return false;
 const path = scope.slice(NOTE_SCOPE.length);
 return task.related.includes(path) || task.lists.includes(path);
}

function matchesScope(task: Task, scope: TaskScope, today: string, listLink?: string): boolean {
 if (scope === 'done') return task.status === 'done';
 if (task.status === 'done') return false;
 if (scope.startsWith(NOTE_SCOPE) || scope.startsWith(DAY_SCOPE)) return matchesNoteScope(task, scope);
 switch (scope) {
  case 'all': return true;
  case 'inbox': return task.lists.length === 0;
  case 'my-day': return task.todoPlanned === today;
  case 'today': return !!task.due && task.due <= today;
  case 'upcoming': return !!task.due && task.due > today;
  case 'important': return task.important === true;
  case 'recurring': return !!task.repeatRule;
  default: return listLink !== undefined && task.lists.includes(listLink);
 }
}
export function selectTasks(tasks: Task[], scope: TaskScope, listLink?: string, today = localDate()): Task[] {
 const filter = smartScope(scope);
 const predicate = filter && smartPredicate(filter, today, nextDate(today));
 return tasks.filter(predicate ?? (task => matchesScope(task, scope, today, listLink)))
  .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id) || a.path.localeCompare(b.path));
}
/** Navigation counts share membership rules, without sorting six unused result arrays. */
export function smartViewCounts(tasks: Task[], today: string): Record<SmartView, number> {
 const counts: Record<SmartView, number> = { inbox: 0, 'my-day': 0, today: 0, upcoming: 0, important: 0, all: 0, recurring: 0, done: 0 };
 for (const task of tasks) for (const scope of SMART_VIEWS) if (matchesScope(task, scope, today)) counts[scope]++;
 return counts;
}
export interface TaskGroup { key: string; tasks: Task[]; date?: string }
/** Input is the already selected/sorted view; no note is changed by grouping. */
export function groupTasks(tasks: Task[], scope: string, today: string): TaskGroup[] {
 if (scope !== 'today' && scope !== 'upcoming') return [{ key: 'tasks', tasks }];
 const groups = new Map<string, TaskGroup>();
 for (const task of tasks) {
  if (!task.due) continue;
  const key = scope === 'today' ? (task.due < today ? 'Overdue' : 'Today') : task.due;
  let group = groups.get(key);
  if (!group) { group = { key, tasks: [], ...(scope === 'upcoming' ? { date: key } : {}) }; groups.set(key, group); }
  group.tasks.push(task);
 }
 return [...groups.values()];
}
export function nextDate(today: string): string {
 if (!isDate(today)) throw new Error('Invalid calendar date.');
 const date = new Date(today + 'T12:00:00'); date.setDate(date.getDate() + 1); return localDate(date);
}
export function taskDefaults(scope: string, today: string, day?: string | null): Pick<NewTask, 'todoPlanned' | 'due' | 'important' | 'lists' | 'repeatRule'> {
 if (scope === 'recurring') {
  const due = day ?? today;
  return { due, important: false, lists: [], repeatRule: { cadence: 'daily', interval: 1, anchor: due } };
 }
 return { ...(scope === 'my-day' && { todoPlanned: today }), due: day === null ? undefined : day ?? (scope === 'today' ? today : scope === 'upcoming' ? nextDate(today) : undefined), important: scope === 'important', lists: isSmartView(scope) ? [] : [scope] };
}
export function dueState(due: string | undefined, today: string): 'overdue' | 'today' | 'future' | '' {
	return !due ? '' : due < today ? 'overdue' : due === today ? 'today' : 'future';
}
export function localDate(date = new Date()): string {
	return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export interface TaskStore {
	snapshot(): Promise<Snapshot>;
	readDocument(task: Task): Promise<import('./taskDocument').TaskDocument>;
	saveDocument(original: import('./taskDocument').TaskDocument, edit: import('./taskDocument').TaskEdit): Promise<import('./taskDocument').TaskDocument>;
    readList(list: TaskList): Promise<import('./listDocument').ListDocument>;
    saveList(original: import('./listDocument').ListDocument, edit: import('./listDocument').ListEdit): Promise<string | void>;
    renameNoteToTitle?(note: Task | TaskList, expectedTitle?: string): Promise<void>;
    prepareListRemoval(list: TaskList): Promise<import('./listDocument').ListRemoval>;
    removeList(plan: import('./listDocument').ListRemoval): Promise<string>;
    trashTask(document: import('./taskDocument').TaskDocument): Promise<void>;
	createTask(input: NewTask): Promise<string>;
	duplicateTask(task: Task): Promise<Task>;
	createList(title: string, appearance?: ListAppearance): Promise<void>;
	setTaskStatus(task: Task, status: TaskStatus): Promise<import('./taskDocument').TaskDocument>;
	setCompleted(task: Task, completed: boolean): Promise<import('./taskDocument').TaskDocument>;
	undoOccurrence?(document: import('./taskDocument').TaskDocument): Promise<import('./taskDocument').TaskDocument>;
	syncReminderProperties?(task: Task): Promise<void>;
	watch(callback: () => void): () => void;
	watchRenames(callback: (oldPath: string, newPath: string) => void): () => void;
}

/** Each open note counts once per exact membership, independent of List archive state. */
export function listTaskCounts(tasks: readonly Task[]): Map<string, number> {
 const counts = new Map<string, number>(); const seen = new Set<string>();
 for (const task of tasks) {
  if (task.status === 'done' || seen.has(task.path)) continue; seen.add(task.path);
  for (const path of new Set(task.lists)) counts.set(path, (counts.get(path) || 0) + 1);
 }
 return counts;
}
