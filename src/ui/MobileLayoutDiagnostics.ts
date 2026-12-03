import { App, Notice, TFile } from 'obsidian';

/** Opt-in, bounded geometry trace. Never records values, text, titles or note paths. */
export class MobileLayoutDiagnostics {
 private samples: unknown[] = [];
 private cleanup?: () => void;

 constructor(private app: App) {}
 start(root: HTMLElement): void {
  this.stop(); this.samples = [];
  const win = root.win;
  const doc = root.ownerDocument;
  const started = win.performance.now();
  const timers = new Set<number>();
  const capture = (event: string) => {
   const active = doc.activeElement;
   const nodes: Element[] = [];
   const form = root.querySelector('.todo-quick-add');
   const actions = form?.querySelector('.todo-quick-footer');
   let node: Element | null = form?.querySelector('input') ?? null;
   while (node && nodes.length < 16) { nodes.push(node); node = node.parentElement; }
   const geometry = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const css = win.getComputedStyle(element);
    return { tag: element.tagName, role: element === root ? 'view' : element.matches('.todo-main') ? 'main' : element === form ? 'form' : element.matches('.todo-shell') ? 'shell' : 'ancestor',
     x: rect.x, y: rect.y, width: rect.width, height: rect.height,
     scrollTop: element.scrollTop, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
     overflowY: css.overflowY, position: css.position, display: css.display, transform: css.transform, contain: css.contain, containerType: css.containerType };
   };
   const viewport = win.visualViewport;
   this.samples.push({ ms: Math.round(win.performance.now() - started), event,
    innerHeight: win.innerHeight, innerWidth: win.innerWidth, scrollY: win.scrollY,
    viewport: viewport ? { height: viewport.height, width: viewport.width, offsetTop: viewport.offsetTop, pageTop: viewport.pageTop, scale: viewport.scale } : null,
    formPresent: !!form, activeInsideView: !!active && root.contains(active), activeTag: active?.tagName,
    activeGeometry: active && root.contains(active) ? geometry(active) : null,
    actions: actions ? geometry(actions) : null,
    overlays:Array.from(doc.querySelectorAll('.todo-modal-viewport, .todo-modal-viewport .modal-header, .todo-modal-viewport .modal-content, .todo-modal-viewport .todo-picker-options, .todo-modal-viewport .todo-dialog-actions, .todo-native-navigation, .todo-native-navigation input[type=search], .todo-navigation-lists')).map(geometry),
    keyboardHeight:win.getComputedStyle(doc.body).getPropertyValue('--keyboard-height'),
    nodes: nodes.map(geometry) });
   if (this.samples.length > 400) this.samples.shift();
  };
  const onFocus = () => {
   capture('focus');
   for (const delay of [100, 350, 750]) {
    const timer = win.setTimeout(() => { timers.delete(timer); capture('focus-settled'); }, delay); timers.add(timer);
   }
  };
  let last = 0;
  const onLayout = () => { const now = win.performance.now(); if (now - last > 80) { last = now; capture('layout'); } };
  doc.addEventListener('focusin', onFocus, true); doc.addEventListener('focusout', onFocus, true);
  doc.addEventListener('scroll', onLayout, true); win.addEventListener('resize', onLayout);
  win.visualViewport?.addEventListener('resize', onLayout); win.visualViewport?.addEventListener('scroll', onLayout);
  this.cleanup = () => {
   capture('stop');
   doc.removeEventListener('focusin', onFocus, true); doc.removeEventListener('focusout', onFocus, true);
   doc.removeEventListener('scroll', onLayout, true); win.removeEventListener('resize', onLayout);
   win.visualViewport?.removeEventListener('resize', onLayout); win.visualViewport?.removeEventListener('scroll', onLayout);
   timers.forEach(timer => win.clearTimeout(timer));
  };
  capture('start'); new Notice('Layout recording started. Reproduce keyboard behavior, then export. No task text is recorded.');
 }
 stop(): void { this.cleanup?.(); this.cleanup = undefined; }
 async export(): Promise<void> {
  this.stop();
  if (!this.samples.length) { new Notice('Start layout recording first.'); return; }
  const path = 'M1-mobile-layout-diagnostics.json';
  const content = JSON.stringify({ schema: 1, build: 'm1-layout-diagnostic-1', samples: this.samples }, null, 2);
  const file = this.app.vault.getAbstractFileByPath(path);
  if (file instanceof TFile) await this.app.vault.modify(file, content);
  else await this.app.vault.create(path, content);
  new Notice('Saved ' + path + '. Share this file for analysis.');
 }
}
