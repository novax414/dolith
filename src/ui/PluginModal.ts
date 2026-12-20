import { pickerPosition } from './pickerPosition';
import { nameControl } from './nameControl';
import { Modal, Platform } from 'obsidian';
/** Limit only our modal overlay to the visible window; never resize the task view/body. */
export class PluginModal extends Modal {
 private stopViewport?: () => void;
 private anchor?: HTMLElement;

 openNear(anchor?: HTMLElement): void {
  this.anchor = anchor;
  this.open();
 }

 open(): void {
  this.stopViewport?.();
  const overlay = this.containerEl; const win = overlay.ownerDocument.defaultView!;
  overlay.addClass('todo-modal-viewport'); this.modalEl.addClass('todo-plugin-modal');
  this.contentEl.addClass('obsidian-todo-ui');
  super.open();
  const dialogName = this.modalEl.getAttribute('aria-label'); if (dialogName) nameControl(this.modalEl, dialogName);
  for (const close of Array.from(this.modalEl.querySelectorAll<HTMLElement>('.modal-close-button, .modal-header-button.mod-close'))) {
   if (!close.querySelector('.todo-visually-hidden')) nameControl(close, 'Close');
  }
  for (const control of Array.from(this.modalEl.querySelectorAll<HTMLElement>('button[aria-label], [role=button][aria-label]'))) { const label = control.getAttribute('aria-label'); if (label && control.tagName !== 'INPUT') nameControl(control, label); }
  // The host's raised material includes an iOS backdrop pseudo-element.
  for (const close of Array.from(this.modalEl.querySelectorAll('.modal-header-button.mod-raised:not(.mod-start), .modal-close-button.mod-raised'))) {
   close.classList.remove('mod-raised');
  }
  const viewport = win.visualViewport;
  const anchor = !Platform.isMobile && this.anchor?.ownerDocument === overlay.ownerDocument ? this.anchor : undefined;
  const place = () => {
   const box = anchor?.isConnected ? anchor.getBoundingClientRect() : undefined;
   const bounds = overlay.getBoundingClientRect();
   const visible = !!box && box.width > 0 && box.height > 0 &&
    box.bottom > bounds.top && box.top < bounds.bottom && box.right > bounds.left && box.left < bounds.right;
   overlay.toggleAttribute('data-anchored', visible);
   if (!visible || !box) return;
   const { width, height } = this.modalEl.getBoundingClientRect();
   const { x, y } = pickerPosition(box, bounds, width, height);
   this.modalEl.setCssProps({ '--todo-picker-x': x + 'px', '--todo-picker-y': y + 'px' });
  };
  const update = () => {
   const keyboard = Number.parseFloat(win.getComputedStyle(overlay.ownerDocument.body).getPropertyValue('--keyboard-height')) || 0;
   const height = Math.max(1, Math.min(viewport?.height || win.innerHeight, win.innerHeight - keyboard));
   overlay.setCssProps({ '--todo-visible-height': `${height}px`, '--todo-visible-width': `${viewport?.width || win.innerWidth}px`, '--todo-visible-left': `${viewport?.offsetLeft || 0}px`, '--todo-visible-top': `${viewport?.offsetTop || 0}px` });
   overlay.toggleAttribute('data-compact', height < 400);
   if (anchor) place();
  };
  update(); viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll', update); win.addEventListener('resize', update);
  const observer = new win.MutationObserver(update);
  observer.observe(overlay.ownerDocument.body, { attributes: true, attributeFilter: ['style'] });
  observer.observe(overlay.ownerDocument.documentElement, { attributes: true, attributeFilter: ['style'] });
  // Scrolling the picker results cannot move its trigger.
  const trackAnchor = (event: Event) => {
   if (event.target instanceof win.Node && this.modalEl.contains(event.target)) return;
   place();
  };
  const resize = anchor ? new win.ResizeObserver(place) : undefined;
  if (anchor && resize) {
   resize.observe(this.modalEl);
   resize.observe(anchor);
   win.addEventListener('scroll', trackAnchor, true);
  }
  this.stopViewport = () => { resize?.disconnect(); if (anchor) win.removeEventListener('scroll', trackAnchor, true); observer.disconnect(); viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update); win.removeEventListener('resize', update); };
 }
 close(): void { this.stopViewport?.(); this.stopViewport = undefined; this.anchor = undefined; super.close(); }
}
