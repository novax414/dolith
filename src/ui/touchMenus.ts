import { isWindowElement } from './windowElement';
import { LONG_PRESS_MS, TASK_HOLD_MS, TouchMenuSequence } from './TouchMenuSequence';

/** Only task/List surfaces own a long press. Obsidian still owns the menu and its dismissal. */
export function registerTouchMenus(root: HTMLElement): () => void {
 const doc = root.ownerDocument;
 const win = doc.defaultView!;
 const sequence = new TouchMenuSequence({ now: () => Date.now(), set: (callback, delay) => win.setTimeout(callback, delay), clear: timer => win.clearTimeout(timer) });
 const synthetic = new WeakSet<Event>();
 const start = (event: TouchEvent) => {
  if (event.touches.length !== 1) {
   if (!sequence.openingTouchActive) sequence.reset();
   return;
  }
  sequence.reset();
  const origin = event.target;
  if (!(isWindowElement(origin, win))) return;
  if (origin.closest('[data-list-reorder], [data-task-reorder]')) return;
  const surface = origin.closest('[data-todo-touch-menu]');
  const touch = event.touches[0];
  if (!surface || !root.contains(surface) || !touch) return;
  const { identifier, clientX, clientY } = touch;
  sequence.start(identifier, clientX, clientY, () => {
   if (!root.contains(surface)) return false;
   const context = new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 });
   synthetic.add(context);
   return !surface.dispatchEvent(context);
  }, surface.matches('.todo-task, .todo-planner-task') ? TASK_HOLD_MS : LONG_PRESS_MS);
 };
 const move = (event: TouchEvent) => {
  for (const touch of Array.from(event.changedTouches)) sequence.move(touch.identifier, touch.clientX, touch.clientY);
 };
 const consume = (event: Event) => {
  if (event.cancelable) event.preventDefault();
  event.stopImmediatePropagation();
 };
 const end = (event: TouchEvent) => {
  for (const touch of Array.from(event.changedTouches)) if (sequence.finish(touch.identifier)) { consume(event); break; }
 };
 const pointerUp = (event: PointerEvent) => {
  if (event.pointerType === 'touch' && event.isPrimary && sequence.openingTouchActive) consume(event);
 };
 const context = (event: Event) => {
  if (!synthetic.has(event) && sequence.ignoreContextMenu) consume(event);
 };
 const click = (event: MouseEvent) => {
  if (event.detail && sequence.suppressClick()) consume(event);
 };
 const resetOnMouse = (event: PointerEvent) => {
  if (event.pointerType === 'mouse' && !sequence.openingTouchActive) sequence.reset();
 };
 win.addEventListener('touchstart', start, { capture: true, passive: true });
 win.addEventListener('touchmove', move, { capture: true, passive: true });
 win.addEventListener('touchend', end, { capture: true, passive: false });
 win.addEventListener('touchcancel', end, true);
 win.addEventListener('pointerup', pointerUp, true);
 win.addEventListener('pointerdown', resetOnMouse, true);
 win.addEventListener('mousedown', click, true);
 win.addEventListener('mouseup', click, true);
 win.addEventListener('click', click, true);
 root.addEventListener('contextmenu', context, true);
 return () => {
  sequence.reset();
  win.removeEventListener('touchstart', start, true);
  win.removeEventListener('touchmove', move, true);
  win.removeEventListener('touchend', end, true);
  win.removeEventListener('touchcancel', end, true);
  win.removeEventListener('pointerup', pointerUp, true);
  win.removeEventListener('pointerdown', resetOnMouse, true);
  win.removeEventListener('mousedown', click, true);
  win.removeEventListener('mouseup', click, true);
  win.removeEventListener('click', click, true);
  root.removeEventListener('contextmenu', context, true);
 };
}
