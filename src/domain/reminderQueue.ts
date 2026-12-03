import type { Task } from './task';

export function reminderKey(task: Task): string {
 return JSON.stringify([task.id, task.path, task.reminderAt]);
}

export function activeReminders(tasks: readonly Task[]): Task[] {
 return tasks.filter(task => task.status !== 'done' && !task.reminderHandled && task.reminderAt)
  .sort((left, right) => left.reminderAt!.localeCompare(right.reminderAt!) || left.path.localeCompare(right.path));
}

export function matchesReminder(current: Task, scheduled: Task): boolean {
 return current.status !== 'done' && !current.reminderHandled && current.id === scheduled.id &&
  current.path === scheduled.path && !!current.reminderAt && current.reminderAt === scheduled.reminderAt;
}
