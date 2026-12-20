import { readOrder } from '../domain/manualOrder.ts';
import { TASK_ORDERS } from '../domain/taskSearch.ts';
import type { SortDirection, TaskOrder } from '../domain/taskSearch';
import { PLANNER_LAYOUTS } from '../domain/planningViews.ts';
import type { PlannerLayout } from '../domain/planningViews';

export const OVERDUE_RANGES = [0, 7, 30] as const;
type OverdueRange = typeof OVERDUE_RANGES[number];
export type CalendarPeriod = 'week' | 'month';

export interface ViewPreference {
 layout: PlannerLayout;
 order: TaskOrder | 'manual';
 manualOrder?: string[];
 direction: SortDirection;
 showCompleted: boolean;
 descriptionPreview?: boolean;
 hideMetadata?: boolean;
 calendarPeriod?: CalendarPeriod;
 overdueRange?: OverdueRange;
}

export function readViewPreferences(value: unknown): Map<string, ViewPreference> {
 const preferences = new Map<string, ViewPreference>();
 if (typeof value !== 'object' || !value || Array.isArray(value)) return preferences;
 const entries: [string, unknown][] = Object.entries(value);
 for (const [key, entry] of entries) {
  if (!key.startsWith('scope:') && !key.startsWith('list:')) continue;
  if (typeof entry !== 'object' || !entry || !('layout' in entry) || !('order' in entry) ||
   !('direction' in entry) || !('showCompleted' in entry)) continue;
  const layout = PLANNER_LAYOUTS.find(option => option === entry.layout);
  const order = entry.order === 'manual' ? 'manual' : TASK_ORDERS.find(option => option === entry.order);
  const { direction, showCompleted } = entry;
  if (layout && order && (direction === 'asc' || direction === 'desc') && typeof showCompleted === 'boolean') {
   preferences.set(key, { layout, order, direction, showCompleted,
    ...('hideMetadata' in entry && entry.hideMetadata === true ? { hideMetadata: true } : {}),
    ...('descriptionPreview' in entry && entry.descriptionPreview === true ? { descriptionPreview: true } : {}),
    ...('calendarPeriod' in entry && (entry.calendarPeriod === 'week' || entry.calendarPeriod === 'month')
     ? { calendarPeriod: entry.calendarPeriod } : {}),
    ...('overdueRange' in entry && (entry.overdueRange === 7 || entry.overdueRange === 30) ? { overdueRange: entry.overdueRange } : {}),
    ...('manualOrder' in entry ? { manualOrder: readOrder(entry.manualOrder) } : {}) });
  }
 }
 return preferences;
}

export function taskViewPreference(preferences: ReadonlyMap<string, ViewPreference>, key: string, scope: string): ViewPreference {
 const saved = preferences.get(key);
 if (saved && (saved.order !== 'completed' || scope === 'done')) return saved;
 return defaultViewPreference(scope);
}

export function defaultViewPreference(scope: string): ViewPreference {
 return { layout: 'list', order: scope === 'done' ? 'completed' : 'date', direction: scope === 'done' ? 'desc' : 'asc', showCompleted: true };
}
