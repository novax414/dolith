import { isWindowElement } from './windowElement';
import { liftDragPreview, scrollWhileDragging } from './showTaskDragPreview';
import type { DragHandlers, DragPoint } from './showTaskDragPreview';
import { LONG_PRESS_MS, TASK_HOLD_MS } from './TouchMenuSequence';

export function registerTouchDrag(root: HTMLElement, prepare: (target: EventTarget | null) =>
 { row: HTMLElement; handlers: DragHandlers } | undefined, mode: 'navigation' | 'list' | 'board'): () => void {
 const doc = root.ownerDocument;
 const win = doc.defaultView!;
 const capture = mode !== 'list';
 const surface = capture ? win : root;
 let contact: { id: number; row: HTMLElement; handlers: DragHandlers; start: DragPoint; armed: boolean } | undefined;
 let timer: number | undefined;
 let frame: number | undefined;
 let point: DragPoint | undefined;
 let preview: ReturnType<typeof liftDragPreview> | undefined;
 let ignoreClick = false;

 const stop = () => {
  if (timer !== undefined) win.clearTimeout(timer);
  if (frame !== undefined) win.cancelAnimationFrame(frame);
  timer = frame = undefined;
  point = undefined;
  if (contact) delete contact.row.dataset.pickup;
  contact = undefined;
  delete root.dataset.dragging;
 };
 const cancel = () => {
  contact?.handlers.cancel();
  stop();
  preview?.remove();
  preview = undefined;
 };
 const start = (event: TouchEvent) => {
  cancel();
  ignoreClick = false;
  const hit = event.touches[0];
  if (event.touches.length !== 1 || !hit ||
      (isWindowElement(event.target, win) && event.target.closest('input, .todo-check, .todo-important'))) return;
  const candidate = prepare(event.target);
  if (!candidate) return;
  const next = { ...candidate, id: hit.identifier, start: { x: hit.clientX, y: hit.clientY }, armed: false };
  contact = next;
  timer = win.setTimeout(() => {
   if (contact !== next || !next.row.isConnected) return;
   next.armed = true;
   next.row.dataset.pickup = 'true';
  }, mode === 'navigation' ? LONG_PRESS_MS : TASK_HOLD_MS);
 };
 const track = () => {
  if (!point || !contact?.row.isConnected) { cancel(); return; }
  const { x, y } = point;
  scrollWhileDragging(contact.row, point);
  preview?.move(point);
  contact.handlers.hover(doc.elementFromPoint(x, y), point);
  frame = win.requestAnimationFrame(track);
 };
 const move = (event: Event) => {
  if (!(event instanceof win.TouchEvent) || !contact) return;
  if (event.touches.length !== 1 || !contact.row.isConnected) { cancel(); return; }
  const hit = Array.from(event.changedTouches).find(touch => touch.identifier === contact?.id);
  if (!hit) return;
  const moved = Math.hypot(hit.clientX - contact.start.x, hit.clientY - contact.start.y) > 8;
  if (!contact.armed) {
   if (moved) cancel();
   return;
  }
  if (event.cancelable) event.preventDefault();
  if (!preview && moved) {
   preview = liftDragPreview(contact.row, contact.start);
   root.dataset.dragging = 'true';
  }
  if (preview) {
   point = { x: hit.clientX, y: hit.clientY };
   if (frame === undefined) track();
  }
 };
 const end = (event: Event) => {
  if (!(event instanceof win.TouchEvent) || !contact) return;
  const active = contact;
  const hit = Array.from(event.changedTouches).find(touch => touch.identifier === active.id);
  if (!hit) return;
  if (!active.row.isConnected || !active.armed || event.type === 'touchcancel') { cancel(); return; }
  if (event.cancelable) event.preventDefault();
  ignoreClick = true;
  const release = { x: hit.clientX, y: hit.clientY };
  const lifted = preview;
  const destination = lifted ? doc.elementFromPoint(release.x, release.y) : null;
  preview = undefined;
  stop();
  if (lifted) {
   lifted.move(release);
   try {
    const result = active.handlers.drop(destination, release);
    if (result) void result.then(lifted.remove, lifted.remove);
    else lifted.remove();
   } catch (error) {
    lifted.remove();
    throw error;
   }
  } else {
   const target = active.row.querySelector('.todo-task-content') ?? active.row;
   target.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: release.x, clientY: release.y }));
  }
 };
 const click = (event: MouseEvent) => {
  if (!ignoreClick || event.detail === 0) return;
  event.preventDefault();
  event.stopPropagation();
  ignoreClick = false;
 };
 const context = (event: MouseEvent) => {
  if (event.isTrusted && (contact || ignoreClick)) { event.preventDefault(); event.stopPropagation(); }
 };
 const mouseDown = (event: PointerEvent) => {
  if (event.pointerType !== 'touch') { ignoreClick = false; cancel(); }
 };
 root.addEventListener('touchstart', start, { passive: true });
 surface.addEventListener('touchmove', move, { capture, passive: false });
 surface.addEventListener('touchend', end, { capture, passive: false });
 surface.addEventListener('touchcancel', end, capture);
 win.addEventListener('blur', cancel);
 root.addEventListener('pointerdown', mouseDown, true);
 root.addEventListener('click', click, true);
 root.addEventListener('contextmenu', context, true);
 return () => {
  cancel();
  root.removeEventListener('touchstart', start);
  surface.removeEventListener('touchmove', move, capture);
  surface.removeEventListener('touchend', end, capture);
  surface.removeEventListener('touchcancel', end, capture);
  win.removeEventListener('blur', cancel);
  root.removeEventListener('pointerdown', mouseDown, true);
  root.removeEventListener('click', click, true);
  root.removeEventListener('contextmenu', context, true);
 };
}