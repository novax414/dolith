import type { ListAppearance } from '../domain/listAppearance';
import type { SmartView } from '../domain/task';

export const OPTIONAL_SIDEBAR_VIEWS = ['inbox', 'my-day', 'today', 'upcoming', 'important', 'recurring', 'done'] as const satisfies readonly SmartView[];
export type OptionalSidebarView = typeof OPTIONAL_SIDEBAR_VIEWS[number];

export function readHiddenSidebarViews(value: unknown): OptionalSidebarView[] {
 return Array.isArray(value) ? OPTIONAL_SIDEBAR_VIEWS.filter(view => value.includes(view)) : [];
}

export const SIDEBAR_MARKERS: Record<SmartView | 'search', Required<ListAppearance>> = {
 search: { icon: 'search', color: 'blue' },
 inbox: { icon: 'inbox', color: 'cyan' },
 'my-day': { icon: 'sun', color: 'yellow' },
 today: { icon: 'calendar-check', color: 'orange' },
 upcoming: { icon: 'calendar-range', color: 'blue' },
 important: { icon: 'star', color: 'yellow' },
 all: { icon: 'list-checks', color: 'purple' },
 recurring: { icon: 'repeat', color: 'teal' },
 done: { icon: 'circle-check', color: 'green' },
};
