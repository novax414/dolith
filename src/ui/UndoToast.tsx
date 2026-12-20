import { NamedButton } from './NamedButton';
import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';
import { Icon } from './Icon';
export function UndoToast({ host, disabled, undo, dismiss, message = 'Removed from Important', aboveReschedule = false, action }: { host: HTMLElement; disabled: boolean; undo: () => void; dismiss: () => void; message?: string; aboveReschedule?: boolean; action?: object }) {
 const toast = useRef<HTMLDivElement>(null);
 useEffect(() => {
  const doc = host.ownerDocument;
  const win = doc.defaultView!;
  const element = toast.current;
  if (!element) return;
  let timer: number | undefined;
  let hovered = win.matchMedia('(hover: hover)').matches && element.matches(':hover');
  let focused = element.contains(doc.activeElement);
  const refresh = () => {
   win.clearTimeout(timer);
   if (!hovered && !focused) timer = win.setTimeout(dismiss, 10_000);
  };
  const enter = (event: PointerEvent) => { if (event.pointerType === 'mouse') { hovered = true; refresh(); } };
  const leave = (event: PointerEvent) => { if (event.pointerType === 'mouse') { hovered = false; refresh(); } };
  const focusIn = () => { focused = true; refresh(); };
  const focusOut = (event: FocusEvent) => {
   focused = event.relatedTarget instanceof win.Node && element.contains(event.relatedTarget);
   refresh();
  };
  element.addEventListener('pointerenter', enter);
  element.addEventListener('pointerleave', leave);
  element.addEventListener('focusin', focusIn);
  element.addEventListener('focusout', focusOut);
  refresh();
  return () => {
   win.clearTimeout(timer);
   element.removeEventListener('pointerenter', enter);
   element.removeEventListener('pointerleave', leave);
   element.removeEventListener('focusin', focusIn);
   element.removeEventListener('focusout', focusOut);
  };
 }, [host, dismiss, action]);
 return createPortal(<div ref={toast} className="obsidian-todo-ui todo-undo-toast" data-above-reschedule={aboveReschedule || undefined} role="status"><span>{message}</span><button type="button" className="todo-quiet-button" disabled={disabled} onClick={undo}>Undo</button><NamedButton type="button" className="todo-icon-button todo-glyph-close-button" label="Dismiss undo" onClick={dismiss}><Icon name="close"/></NamedButton></div>, host.ownerDocument.body);
}
