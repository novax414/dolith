import { useId, useRef } from 'react';
import type { PointerEvent } from 'react';
import { clampDetailWidth, DETAIL_WIDTH_MIN } from './detailPaneWidth';

export function DetailSplitter({ paneId, width, max, preview, commit }: {
 paneId: string; width: number; max: number; preview: (width?: number) => void; commit: (width: number) => void;
}) {
 const name = useId();
 const drag = useRef<{ pointer: number; x: number; width: number; sign: number } | undefined>(undefined);
 function widthAt(event: PointerEvent<HTMLDivElement>): number | undefined {
  const start = drag.current;
  if (start?.pointer !== event.pointerId) return;
  return clampDetailWidth(start.width + (event.clientX - start.x) * start.sign, max);
 }
 function cancel(): void {
  drag.current = undefined;
  preview();
 }
 return <div role="separator" tabIndex={0} aria-labelledby={name} aria-orientation="vertical" aria-controls={paneId}
  aria-valuemin={DETAIL_WIDTH_MIN} aria-valuemax={max} aria-valuenow={width}
  className="todo-detail-splitter"
  onPointerDown={event => {
   if (!event.isPrimary || event.button !== 0) return;
   const rtl = event.currentTarget.ownerDocument.defaultView?.getComputedStyle(event.currentTarget).direction === 'rtl';
   event.preventDefault();
   drag.current = { pointer: event.pointerId, x: event.clientX, width, sign: rtl ? 1 : -1 };
   event.currentTarget.setPointerCapture(event.pointerId);
  }}
  onPointerMove={event => {
   const next = widthAt(event);
   if (next !== undefined) preview(next);
  }}
  onPointerUp={event => {
   const next = widthAt(event);
   if (next === undefined) return;
   const start = drag.current?.width;
   cancel();
   if (next !== start) commit(next);
  }}
  onPointerCancel={cancel} onLostPointerCapture={cancel}
  onKeyDown={event => {
   const rtl = event.currentTarget.ownerDocument.defaultView?.getComputedStyle(event.currentTarget).direction === 'rtl';
   const step = (event.shiftKey ? 48 : 16) * (rtl ? -1 : 1);
   const widths: Record<string, number> = { ArrowLeft: width + step, ArrowRight: width - step, Home: DETAIL_WIDTH_MIN, End: max };
   const next = widths[event.key];
   if (typeof next !== 'number') return;
   event.preventDefault();
   const clamped = clampDetailWidth(next, max);
   if (clamped !== width) commit(clamped);
  }}>
  <span id={name} className="todo-visually-hidden">Resize task details</span>
 </div>;
}
