interface Bounds { left: number; top: number; right: number; bottom: number }

/** Return coordinates relative to the modal overlay, keeping its margins on screen. */
export function pickerPosition(anchor: Bounds, viewport: Bounds, width: number, height: number) {
 const margin = 8;
 const gap = 6;
 const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
 const below = viewport.bottom - margin - anchor.bottom - gap;
 const above = anchor.top - gap - viewport.top - margin;
 const preferred = height > below && above > below ? anchor.top - gap - height : anchor.bottom + gap;
 return {
  x: clamp(anchor.left, viewport.left + margin, viewport.right - margin - width) - viewport.left,
  y: clamp(preferred, viewport.top + margin, viewport.bottom - margin - height) - viewport.top,
 };
}
