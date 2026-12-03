const surfaces = '.obsidian-todo-view, .todo-embedded, .todo-modal-viewport, .todo-note-picker, .todo-data-folder-setting';
const textFields = 'textarea, input:not([type]), input:is([type=text], [type=search], [type=number], [type=url], [type=email], [type=tel], [type=password])';
const margin = 12;

type Bounds = { top: number; bottom: number };

function scrollBounds(element: HTMLElement): Bounds {
 const top = element.getBoundingClientRect().top + element.clientTop;
 return { top, bottom: top + element.clientHeight };
}

/** Reveal an active Dolith field in the host's existing scrollports. */
export function registerMobileFieldVisibility(doc: Document): () => void {
 const win = doc.defaultView!;
 let end: (() => void) | undefined;

 const focus = (event: Event) => {
  const target = event.target;
  if (!(target instanceof win.HTMLInputElement || target instanceof win.HTMLTextAreaElement) ||
      !target.matches(textFields) || !target.closest(surfaces) || target.disabled || target.readOnly) return;
  const field = target;
  end?.();

  const parents: { element: HTMLElement; scroll: boolean }[] = [];
  for (let element = field.parentElement; element && element !== doc.body; element = element.parentElement) {
   const overflow = win.getComputedStyle(element).overflowY;
   if (overflow !== 'visible') parents.push({ element, scroll: /^(auto|scroll|overlay)$/.test(overflow) });
  }
  const scrollers = parents.filter(parent => parent.scroll).map(parent => parent.element);
  const scrollport = scrollers[0];
  const basePadding = scrollport ? parseFloat(win.getComputedStyle(scrollport).paddingBottom) || 0 : 0;
  const previousPadding = scrollport?.style.getPropertyValue('padding-bottom') ?? '';
  const previousPriority = scrollport?.style.getPropertyPriority('padding-bottom');
  const viewport = win.visualViewport;
  let frame = 0;
  let extraPadding = 0;
  let retry = 0;

  const restorePadding = () => {
   if (!scrollport || !extraPadding) return;
   if (previousPadding) scrollport.style.setProperty('padding-bottom', previousPadding, previousPriority);
   else scrollport.style.removeProperty('padding-bottom');
   extraPadding = 0;
  };

  const reveal = () => {
   frame = 0;
   if (doc.activeElement !== field || !field.isConnected) { stop(); return; }
   const keyboard = parseFloat(win.getComputedStyle(field).getPropertyValue('--keyboard-height')) || 0;
   const top = viewport?.offsetTop ?? 0;
   const bottom = Math.min(top + (viewport?.height ?? win.innerHeight), win.innerHeight - Math.max(0, keyboard));
   if (bottom <= top) return;
   const available = parents.reduce((bounds, parent) => {
    const box = scrollBounds(parent.element);
    return { top: Math.max(bounds.top, box.top), bottom: Math.min(bounds.bottom, box.bottom) };
   }, { top, bottom });

   if (field instanceof win.HTMLTextAreaElement && available.bottom > available.top) {
    // Let growing editors use the space above the keyboard, then scroll inside the field.
    const limit = Math.floor(Math.max(44, available.bottom - available.top - margin * 2));
    field.style.setProperty('--todo-focused-editor-max', limit + 'px');
    if (field.selectionStart === field.value.length && field.selectionEnd === field.value.length &&
        field.scrollHeight > field.clientHeight) field.scrollTop = field.scrollHeight;
   }
   if (scrollport && bottom < win.innerHeight) {
    const bounds = scrollBounds(scrollport);
    const covered = Math.max(0, bounds.bottom - bottom);
    const needed = field.getBoundingClientRect().bottom - bottom + margin;
    const remaining = scrollport.scrollHeight - scrollport.clientHeight - scrollport.scrollTop;
    // The host already supplies room in some panes. Add space only if it runs out.
    if (covered && (extraPadding || needed > remaining) && available.bottom > available.top) {
     const padding = Math.ceil(covered + margin);
     if (extraPadding !== padding) scrollport.style.setProperty('padding-bottom', basePadding + padding + 'px');
     extraPadding = padding;
    } else restorePadding();
   } else restorePadding();

   for (const element of scrollers) {
    const bounds = scrollBounds(element);
    const visibleTop = Math.max(top, bounds.top);
    const visibleBottom = Math.min(bottom, bounds.bottom);
    const target = field.getBoundingClientRect();
    if (visibleBottom <= visibleTop) continue;
    const inset = Math.min(margin, Math.max(0, (visibleBottom - visibleTop - target.height) / 2));
    if (target.bottom > visibleBottom - inset) element.scrollTop += Math.ceil(target.bottom - visibleBottom + inset);
    else if (target.top < visibleTop + inset) element.scrollTop -= Math.ceil(visibleTop + inset - target.top);
   }
  };
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(reveal); };
  const checkAfterKeyboard = () => {
   schedule();
   win.clearTimeout(retry);
   retry = win.setTimeout(schedule, 350);
  };
  const size = new win.ResizeObserver(schedule);
  size.observe(field);
  for (const parent of parents) size.observe(parent.element);
  const host = new win.MutationObserver(schedule);
  for (const element of [doc.body, doc.documentElement]) host.observe(element, { attributes: true, attributeFilter: ['style', 'class'] });
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  win.addEventListener('resize', schedule);
  const keyDown = (event: Event) => {
   // Enter can insert a saved step above the still-focused editor without firing input.
   if (event instanceof win.KeyboardEvent && event.key === 'Enter' && !event.isComposing) schedule();
  };
  field.addEventListener('input', schedule);
  field.addEventListener('keydown', keyDown);
  field.addEventListener('pointerup', checkAfterKeyboard);
  field.addEventListener('blur', stop, { once: true });
  end = stop;
  checkAfterKeyboard();

  function stop() {
   win.cancelAnimationFrame(frame);
   win.clearTimeout(retry);
   size.disconnect();
   host.disconnect();
   viewport?.removeEventListener('resize', schedule);
   viewport?.removeEventListener('scroll', schedule);
   win.removeEventListener('resize', schedule);
   field.removeEventListener('input', schedule);
   field.removeEventListener('keydown', keyDown);
   field.removeEventListener('pointerup', checkAfterKeyboard);
   field.removeEventListener('blur', stop);
   field.style.removeProperty('--todo-focused-editor-max');
   restorePadding();
   end = undefined;
  }
 };
 doc.addEventListener('focusin', focus);
 return () => { end?.(); doc.removeEventListener('focusin', focus); };
}