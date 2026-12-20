export const getLanguage = () => 'en';
export const Platform = { isMobile: false };
export class App {} export class TFile {} export class Modal { open() {} close() {} }
export const menus = [];
export class Menu {
 constructor() { this.opens = 0; this.items = []; menus.push(this); }
 static forEvent() { throw Error('forEvent schedules another implicit opening; use one explicit presenter'); }
 addItem(configure) { const item = { setTitle(title) { this.title = title; return this; }, setIcon() { return this; }, setWarning() { return this; }, onClick(callback) { this.callback = callback; return this; } }; configure(item); this.items.push(item); return this; }
 addSeparator() { return this; } setUseNativeMenu() { return this; }
 onHide(callback) { this.hidden = callback; }
 hide() { this.hidden?.(); }
 showAtMouseEvent() { this.opens++; } showAtPosition() { this.opens++; }
}
export class Notice {} export class FuzzySuggestModal extends Modal {}

export class ItemView { constructor(leaf) { this.app = leaf.app; this.contentEl = leaf.contentEl; } }
export class WorkspaceLeaf {}
export function setIcon(element, name) { element.dataset.icon = name; }

export function getIconIds() { return ['list','book-open','sparkles']; }
