import type { Menu } from 'obsidian';
import { hostFragment } from './hostFragment.ts';

// An event in a pop-out can belong to a different JavaScript realm.
export function menuTarget(event: MouseEvent): Element | undefined {
 const target = event.target as Element | null;
 return typeof target?.closest === 'function' ? target : undefined;
}

/** Keep the host's label semantics while distinguishing non-interactive menu headings. */
export function addMenuHeading(menu: Menu, event: MouseEvent, title: string): void {
 const doc = menuTarget(event)?.ownerDocument;
 if (!doc) {
  menu.addItem(item => item.setTitle(title).setIsLabel(true));
  return;
 }
 const fragment = hostFragment(doc);
 fragment.createSpan({ cls: 'dolith-menu-heading', text: title });
 menu.addItem(item => item.setTitle(fragment).setIsLabel(true));
}

export function showMenu(menu: Menu, event: MouseEvent): void {
 event.preventDefault();
 event.stopPropagation();
 const target = menuTarget(event);
 if (target && !event.clientX && !event.clientY) {
  const doc = target.ownerDocument;
  const box = target.getBoundingClientRect();
  menu.showAtPosition({ x: box.left, y: box.bottom }, doc);
  return;
 }
 menu.showAtMouseEvent(event);
}
