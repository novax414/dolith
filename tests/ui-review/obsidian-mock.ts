export const getLanguage = () => navigator.language.startsWith('cs') ? 'cs' : 'en';
import { LIST_ICONS } from '../../src/ui/ListAppearancePicker';
// Browser-only public host adapter. Real plugin controllers/content, simulated host chrome.
export const Platform = { isMobile: document.body.classList.contains('is-mobile'), isIosApp: false };
export function setIcon(element: HTMLElement, name: string): void { element.dataset.icon = name; element.textContent = name.includes('calendar') ? '\u25a6' : name.includes('chevron') ? '\u2039' : '\u22ef'; }
export class TFile {
 constructor(public path: string) {}
 get basename(): string { return this.path.split('/').at(-1)?.replace(/\.md$/, '') ?? ''; }
}
export class Modal {
 containerEl: HTMLDivElement; modalEl: HTMLDivElement; contentEl: HTMLDivElement; private heading: HTMLElement;
 private key = (event:KeyboardEvent) => { if(event.key==='Escape' && Array.from(document.querySelectorAll('dialog,[role="dialog"]')).at(-1)===this.modalEl){event.preventDefault();this.close();} };
 constructor(public app: unknown) { this.containerEl=document.createElement('div');this.containerEl.className='modal-container';this.modalEl=document.createElement('div');this.modalEl.setAttribute('role','dialog');this.modalEl.className='modal';this.containerEl.append(this.modalEl);const header=document.createElement('div');header.className='modal-header';this.heading=document.createElement('h2');this.heading.className='modal-title';header.append(this.heading);this.modalEl.append(header);const close=document.createElement('button');close.className='modal-header-button mod-raised clickable-icon';close.setAttribute('aria-label','Close dialog');close.textContent='×';close.onclick=()=>this.close();this.modalEl.append(close);this.contentEl=document.createElement('div');this.contentEl.className='modal-content';this.modalEl.append(this.contentEl); }
 setTitle(title:string):void {this.heading.textContent=title;this.modalEl.setAttribute('aria-label',title);}
 open():void {document.body.append(this.containerEl);document.addEventListener('keydown',this.key);this.onOpen();}
 close():void {document.removeEventListener('keydown',this.key);this.onClose();this.containerEl.remove();}
 onOpen():void {} onClose():void {}
}
class MenuItem {
 title:string|DocumentFragment='';icon='';warning=false;disabled=false;label=false;checked:boolean|null=null;callback:(event:MouseEvent)=>unknown=()=>undefined;
 setTitle(title:string|DocumentFragment):this{this.title=title;return this;}setIcon(icon:string):this{this.icon=icon;return this;}setChecked(checked:boolean|null):this{this.checked=checked;return this;}setIsLabel(label:boolean):this{this.label=label;return this;}setDisabled(disabled:boolean):this{this.disabled=disabled;return this;}setWarning(warning:boolean):this{this.warning=warning;return this;}onClick(callback:(event:MouseEvent)=>unknown):this{this.callback=callback;return this;}
}
export class Menu {
 private items:MenuItem[]=[];
 private separators=0;
 private menu?: HTMLDialogElement;
 private hidden?: () => void;
 onHide(callback: () => void): void { this.hidden = callback; }
 hide(): this {
  const menu = this.menu;
  if (menu) {
   this.menu = undefined;
   menu.close();
   menu.remove();
   this.hidden?.();
  }
  return this;
 }
 static forEvent(_event:MouseEvent):Menu{return new Menu();}
 addItem(configure:(item:MenuItem)=>unknown):this{const item=new MenuItem();configure(item);this.items.push(item);return this;}
 setUseNativeMenu(_native:boolean):this{return this;}
 addSeparator():this{this.separators++;return this;}
 showAtMouseEvent(_event:MouseEvent):void{this.show();}showAtPosition(_position:unknown,_doc:Document):void{this.show();}
 private show():void{const menu=document.createElement('dialog');menu.className='fixture-picker fixture-actions obsidian-todo-ui';menu.setAttribute('aria-label','Actions');menu.dataset.separators=String(this.separators);const list=document.createElement('div');list.setAttribute('role','menu');menu.append(list);for(const item of this.items){if(item.label){const label=document.createElement('div');if(typeof item.title==='string')label.textContent=item.title;else label.append(item.title.cloneNode(true));list.append(label);continue;}const button=document.createElement('button');if(item.icon)button.dataset.icon=item.icon;button.disabled=item.disabled;button.setAttribute('role',item.checked===null?'menuitem':'menuitemcheckbox');if(item.checked!==null)button.setAttribute('aria-checked',String(item.checked));if(typeof item.title==='string')button.textContent=item.title;else button.append(item.title.cloneNode(true));button.onclick=event=>{this.hide();void item.callback(event);};list.append(button);}menu.addEventListener('close', () => this.hide());
 menu.addEventListener('click', event => { if (event.target === menu) this.hide(); });
 this.menu = menu;
 document.body.append(menu);menu.showModal();}
}
export class Notice {
 readonly containerEl = document.createElement('div');
 constructor(message: string | DocumentFragment) {
  this.containerEl.setAttribute('role', 'alert');
  if (typeof message !== 'string') this.containerEl.className = 'fixture-timed-notice';
  this.containerEl.append(message);
  this.containerEl.addEventListener('click', () => this.hide());
  document.body.append(this.containerEl);
 }
 hide(): void { this.containerEl.remove(); }
}
export class Component {
 private stop: (() => void)[] = [];
 onload(): void {}
 load(): void { this.onload(); }
 unload(): void { for (const stop of this.stop.splice(0)) stop(); }
 register(callback: () => void): void { this.stop.push(callback); }
 registerDomEvent(element: HTMLElement, name: string, callback: EventListener): void {
  element.addEventListener(name, callback);
  this.register(() => element.removeEventListener(name, callback));
 }
}
export class MarkdownRenderChild extends Component { constructor(public containerEl: HTMLElement) { super(); } }
export const MarkdownRenderer={render:async(text:string,element:HTMLElement):Promise<void>=>{element.textContent=text;}};
export class FuzzySuggestModal<T> extends Modal {getItems():T[]{return [];}setPlaceholder(_text:string):void{}}
export class ItemView {
 contentEl:HTMLElement;app:unknown;
 async setState(_state:unknown,_result:unknown):Promise<void>{}
 constructor(leaf:{contentEl:HTMLElement;app:unknown}){this.contentEl=leaf.contentEl;this.app=leaf.app;}
}

export function getIconIds(): string[] { return [...LIST_ICONS, 'list', 'discord']; }

export class MarkdownView extends ItemView {}

type ScopeShortcut = { modifiers: string[]; key: string; handler: (event: KeyboardEvent) => false | void };
export class Scope {
 private readonly shortcuts: ScopeShortcut[] = [];
 constructor(private readonly parent?: Scope) {}
 register(modifiers: string[], key: string, handler: ScopeShortcut["handler"]): void {
  this.shortcuts.push({ modifiers, key, handler });
 }
 handleKey(event: KeyboardEvent): boolean | void {
  const shortcut=this.shortcuts.find(({modifiers,key}) => event.key===key &&
   event.ctrlKey===modifiers.includes('Ctrl') && event.metaKey===modifiers.includes('Meta') && !event.altKey && !event.shiftKey);
  return shortcut?shortcut.handler(event):this.parent?.handleKey(event);
 }
}
export function fixtureKeymap(): { scope: Scope; keymap: { pushScope(scope: Scope): void; popScope(scope: Scope): void } } {
 const stack: Scope[] = [];
 const scope = new Scope();
 // Like Obsidian, the host shortcut manager intercepts keydown on window capture.
 // Model a root shortcut that claims Ctrl+Enter in inline views but not in a modal.
 scope.register(['Ctrl'], 'Enter', event => {
  return event.target instanceof HTMLElement && event.target.closest('.fixture-host, .todo-embedded') ? false : undefined;
 });
 window.addEventListener('keydown', event=>{
  if ((stack.at(-1) ?? scope).handleKey(event) !== false) return;
  event.preventDefault(); event.stopPropagation();
 }, true);
 return { scope, keymap:{
  pushScope(scope) { if (!stack.includes(scope)) stack.push(scope); },
  popScope(scope) { const i=stack.indexOf(scope); if (i>=0) stack.splice(i,1); },
 } };
}
