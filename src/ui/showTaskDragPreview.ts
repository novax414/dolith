import { isWindowElement } from './windowElement';
export interface DragPoint { x: number; y: number }

export interface DragHandlers {
 hover: (element: Element | null, point: DragPoint) => void;
 drop: (element: Element | null, point: DragPoint) => void | Promise<unknown>;
 cancel: () => void;
}

function edgeSpeed(value: number, min: number, max: number): number {
 const edge = Math.min(42, (max - min) / 4);
 const delta = Math.max(0, value - max + edge) - Math.max(0, min + edge - value);
 return Math.sign(delta) * Math.ceil(Math.abs(delta) / 4);
}

export function scrollWhileDragging(source: HTMLElement, point: DragPoint): void {
 const scrollport = source.closest<HTMLElement>('.obsidian-todo-view, .todo-native-navigation');
 const { x, y } = point;
 const box = scrollport?.getBoundingClientRect();
 if (scrollport && box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
  scrollport.scrollTop += edgeSpeed(y, box.top, box.bottom);
 }
 const board = source.closest<HTMLElement>('.todo-board');
 if (board && board.scrollWidth > board.clientWidth) {
  const box = board.getBoundingClientRect();
  const left = Math.max(box.left, 0);
  const right = Math.min(box.right, source.ownerDocument.documentElement.clientWidth);
  if (x >= left && x <= right && y >= box.top && y <= box.bottom) {
   board.scrollLeft += edgeSpeed(x, left, right);
  }
 }
}

/** Lift the visible row, retaining its footprint and the exact point of pickup. */
export function liftDragPreview(source: HTMLElement, start: DragPoint) {
 const doc = source.ownerDocument;
 const list = source.classList.contains('todo-navigation-list-row');
 const item = source.querySelector<HTMLElement>('.todo-task') ?? source;
 const bounds = item.getBoundingClientRect();
 const layer = doc.body.createDiv();
 layer.className = list ? 'todo-native-navigation todo-list-drag-preview' : 'obsidian-todo-view obsidian-todo-ui todo-task-drag-preview';
 layer.inert = true;
 layer.setAttribute('aria-hidden', 'true');
 const clone = item.cloneNode(true) as HTMLElement;
 clone.classList.remove('is-selected');
 for (const attr of ['id', 'data-task-id', 'data-task-path', 'draggable']) clone.removeAttribute(attr);
 clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
 if (list) {
  const nav = layer.createEl('nav');
  nav.className = 'todo-navigation';
  nav.append(clone);
 } else {
  // Recreate the ancestors that give cards their spacing, typography, and density.
  const context = layer.createDiv();
  context.className = 'todo-shell';
  context.dataset.density = source.closest<HTMLElement>('.todo-shell')?.dataset.density ?? 'normal';
  if (source.matches('.todo-board-card')) context.classList.add('todo-board-card');
  if (source.matches('.todo-planner-task')) context.classList.add('todo-calendar-planning');
  context.append(clone);
 }
 layer.style.width = bounds.width + 'px';
 clone.style.height = bounds.height + 'px';
 source.dataset.taskLifted = 'true';

 const x = start.x - bounds.left;
 const y = start.y - bounds.top;
 return {
  move(point: DragPoint) { layer.style.transform = 'translate(' + (point.x - x) + 'px, ' + (point.y - y) + 'px)'; },
  remove(this: void) { layer.remove(); delete source.dataset.taskLifted; },
 };
}

/** Pointer-based dragging leaves the OS drag cursor out of the interaction. */
export function beginPointerDrag(event: PointerEvent, source: HTMLElement, callbacks: DragHandlers): (() => void) | undefined {
 const doc = source.ownerDocument;
 const win = doc.defaultView;
 if (!win || event.button !== 0 || !event.isPrimary || (event.pointerType === 'touch' && !source.classList.contains('todo-step')) ||
    (isWindowElement(event.target, win) && event.target.closest('input, .todo-check, .todo-important, .todo-step-check, textarea'))) return undefined;

 const start = { x: event.clientX, y: event.clientY };
 let point = start;
 let preview: ReturnType<typeof liftDragPreview> | undefined;
 let frame: number | undefined;
 const board = source.closest<HTMLElement>('.todo-board');
 const draw = () => {
  if (!preview) return;
  if (!source.isConnected) { cancel(); return; }
  scrollWhileDragging(source, point);
  preview.move(point);
  callbacks.hover(doc.elementFromPoint(point.x, point.y), point);
  frame = win.requestAnimationFrame(draw);
 };
 const move = (next: PointerEvent) => {
  if (next.pointerId !== event.pointerId) return;
  point = { x: next.clientX, y: next.clientY };
  if (!preview && Math.hypot(point.x - start.x, point.y - start.y) >= 6) {
   preview = liftDragPreview(source, start);
   board?.setAttribute('data-dragging', 'true');
   draw();
  }
  if (preview) next.preventDefault();
 };
 // Listen for the click produced by mouse release before it reaches a task button.
 const blockClick = (click: MouseEvent) => {
  if (click.detail === 0) return;
  click.preventDefault();
  click.stopImmediatePropagation();
  doc.removeEventListener('click', blockClick, true);
 };
 const stopTracking = () => {
  win.removeEventListener('pointermove', move, true);
  win.removeEventListener('pointerup', finish, true);
  win.removeEventListener('pointercancel', cancel, true);
  win.removeEventListener('blur', cancel);
  win.removeEventListener('keydown', key, true);
  if (frame !== undefined) win.cancelAnimationFrame(frame);
  board?.removeAttribute('data-dragging');
 };
 const clean = () => {
  stopTracking();
  preview?.remove();
  preview = undefined;
 };
 function cancel() { clean(); callbacks.cancel(); }
 function key(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !preview) return;
  e.preventDefault();
  e.stopPropagation();
  cancel();
 }
 function finish(e: PointerEvent) {
  if (e.pointerId !== event.pointerId) return;
  if (!preview) { clean(); return; }
  e.preventDefault();
  doc.addEventListener('click', blockClick, true);
  win?.setTimeout(() => doc.removeEventListener('click', blockClick, true), 0);
  const target = doc.elementFromPoint(e.clientX, e.clientY);
  stopTracking();
  preview.move({ x: e.clientX, y: e.clientY });
  void Promise.resolve().then(() => callbacks.drop(target, { x: e.clientX, y: e.clientY }))
   .finally(clean);
 }
 win.addEventListener('pointermove', move, true);
 win.addEventListener('pointerup', finish, true);
 win.addEventListener('pointercancel', cancel, true);
 win.addEventListener('blur', cancel);
 win.addEventListener('keydown', key, true);
 return clean;
}
