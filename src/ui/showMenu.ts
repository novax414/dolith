import type { Menu } from 'obsidian';

export function showMenu(menu: Menu, event: MouseEvent): void {
 event.preventDefault();
 event.stopPropagation();
 const target = event.target as Node | null;
 const doc = target?.ownerDocument;
 if (doc && !event.clientX && !event.clientY && target?.instanceOf(doc.defaultView!.Element)) {
  const box = target.getBoundingClientRect();
  menu.showAtPosition({ x: box.left, y: box.bottom }, doc);
  return;
 }
 menu.showAtMouseEvent(event);
}
