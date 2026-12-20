import type { KeyboardEvent } from 'react';

/** Navigate the current page without intercepting shortcuts in editors or other panes. */
export function navigateTaskRows(event: KeyboardEvent<HTMLDivElement>): void {
 if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey ||
     event.metaKey || event.shiftKey || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
 const list = event.currentTarget;
 const active = list.ownerDocument.activeElement;
 if (!active || active !== event.target || !list.contains(active)) return;
 const control = ['button.todo-task-content', '.todo-check input', 'button.todo-important']
  .find(selector => active.matches(selector));
 if (!control) return;
 const targets = Array.from(list.querySelectorAll<HTMLElement>('.todo-task ' + control + ':enabled'));
 const index = targets.indexOf(active as HTMLElement);
 if (index < 0) return;
 const next = event.key === 'Home' ? 0 : event.key === 'End' ? targets.length - 1 :
  index + (event.key === 'ArrowDown' ? 1 : -1);
 event.preventDefault();
 event.stopPropagation();
 targets[next]?.focus();
}
