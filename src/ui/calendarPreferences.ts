import type { App } from 'obsidian';
import type { WeekStart } from '../domain/calendarWeek';

export const WEEK_START_KEY = 'obsidian-todo.week-start.v1';

export function readWeekStart(app: App): WeekStart {
 return app.loadLocalStorage(WEEK_START_KEY) === 0 ? 0 : 1;
}
