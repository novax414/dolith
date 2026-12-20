import { isWindowElement } from './windowElement';
import { beginPointerDrag } from './showTaskDragPreview';
import type { DragHandlers } from './showTaskDragPreview';
import { registerTouchDrag } from './registerTouchDrag';

type Move = (from: string, to: string, after: boolean) => void;

export function registerRowReorder(root: HTMLElement, move: Move, taskPreview = false): () => void {
 const win = root.ownerDocument.defaultView!;
 let pointerCleanup: (() => void) | undefined;
 let marked: HTMLElement | undefined;
 const rowAt = (target: EventTarget | null) => {
  const row = isWindowElement(target, win) ? target.closest<HTMLElement>('[data-order-key]') : null;
  return row?.parentElement === root && (row.hasAttribute('data-list-reorder') || taskPreview) ? row : undefined;
 };
 const dropTarget = (element: EventTarget | null, x: number, y: number) => {
  const row = rowAt(element);
  if (row) return row;
  if (!taskPreview) {
   if (!(element instanceof win.Node) || !root.contains(element)) return undefined;
   const rows = Array.from(root.children).map(child => rowAt(child)).filter(row => row !== undefined);
   return rows.find(row => y < row.getBoundingClientRect().bottom) ?? rows.at(-1);
  }
  const bounds = root.getBoundingClientRect();
  const view = root.closest('.obsidian-todo-view');
  if (x < bounds.left || x > bounds.right || y < bounds.bottom || root.parentElement?.nextElementSibling ||
      !(isWindowElement(element, win)) || element.closest('.obsidian-todo-view') !== view ||
      element.closest('.todo-detail-pane, .todo-task-group')) return undefined;
  const last = root.lastElementChild;
  return last instanceof win.HTMLElement ? last : undefined;
 };
 const mark = (row?: HTMLElement, after = false) => {
  if (marked) delete marked.dataset.drop;
  marked = row;
  if (row) row.dataset.drop = after ? 'after' : 'before';
 };
 const after = (row: HTMLElement, y: number) => {
  const rect = row.getBoundingClientRect();
  return y >= rect.top + rect.height / 2;
 };
 const handlers = (row: HTMLElement): DragHandlers => ({
  hover: (element, point) => {
   const target = dropTarget(element, point.x, point.y);
   mark(target === row ? undefined : target, !!target && after(target, point.y));
  },
  drop: (element, point) => {
   const target = dropTarget(element, point.x, point.y);
   mark();
   const from = row.dataset.orderKey;
   const to = target?.dataset.orderKey;
   if (target && from && to && from !== to) move(from, to, after(target, point.y));
  },
  cancel: () => mark(),
 });
 const pointerDown = (event: PointerEvent) => {
  const row = rowAt(event.target);
  if (!row || !event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
  pointerCleanup?.();
  mark();
  pointerCleanup = beginPointerDrag(event, row, handlers(row));
 };
 const stopTouch = registerTouchDrag(root, target => {
  const row = rowAt(target);
  return row ? { row, handlers: handlers(row) } : undefined;
 }, taskPreview ? 'list' : 'navigation');
 root.addEventListener('pointerdown', pointerDown);
 return () => {
  pointerCleanup?.();
  stopTouch();
  mark();
  root.removeEventListener('pointerdown', pointerDown);
 };
}
