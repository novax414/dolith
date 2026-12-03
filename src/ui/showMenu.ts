import type { Menu } from 'obsidian';

export function showMenu(menu: Menu, event: MouseEvent): void {
 event.preventDefault();
 event.stopPropagation();
 const target = event.target as Node | null;
 const doc = target?.ownerDocument;
 const win = doc?.defaultView;
 if (win && !event.clientX && !event.clientY && target instanceof win.Element) {
  const box = target.getBoundingClientRect();
  menu.showAtPosition({ x: box.left, y: box.bottom }, doc);
  return;
 }
 menu.showAtMouseEvent(event);
}
