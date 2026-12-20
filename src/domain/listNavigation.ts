import type { TaskList } from './task';
import { SMART_PREFIX } from './smartList.ts';

export const LIST_ORDER_KEY = 'obsidian-todo-sidebar-list-order';
export const noteListKey = (list: TaskList): string => list.id ? 'id:' + list.id : 'path:' + list.path;
export const smartListKey = (source: string): string => SMART_PREFIX + source;

export type ManagedList =
 | { kind: 'note'; list: TaskList }
 | { kind: 'smart'; source: string; title: string; archived: boolean };