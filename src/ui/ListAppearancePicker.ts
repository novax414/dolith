import { getIconIds, setIcon } from 'obsidian';
import { nameControl } from './nameControl';
import { LIST_COLORS, listAppearance } from '../domain/listAppearance';
import type { ListAppearance } from '../domain/listAppearance';

// Offer common list categories using icons already available in Obsidian.
export const LIST_ICONS = [
 'calendar', 'briefcase', 'book-open', 'house', 'shopping-basket', 'heart', 'star',
 'folder', 'clipboard-list', 'target', 'flag', 'bookmark', 'bell', 'clock', 'pin',
 'graduation-cap', 'library', 'notebook', 'file-text', 'pencil', 'lightbulb', 'search', 'code',
 'laptop', 'monitor', 'headphones', 'camera', 'music', 'film', 'palette', 'gamepad-2',
 'users', 'contact', 'mail', 'message-circle', 'phone', 'handshake', 'building-2', 'globe',
 'wallet', 'credit-card', 'receipt', 'tag', 'shopping-cart', 'package', 'gift', 'wrench',
 'coffee', 'utensils', 'chef-hat', 'apple', 'leaf', 'sprout', 'flower', 'paw-print',
 'dumbbell', 'bike', 'footprints', 'mountain', 'map', 'compass', 'plane', 'train-front',
 'car', 'bus', 'umbrella', 'sun', 'moon', 'zap', 'rocket', 'sparkles',
 'shield', 'key', 'lock', 'paperclip', 'inbox', 'archive', 'check-circle', 'pie-chart',
] as const;
const PAGE_SIZE = 20;
export const DEFAULT_LIST_ICON = 'list';

export function listNameField(form: HTMLElement, title = '') {
 const row = form.createEl('label', { cls: 'todo-list-title' });
 const glyph = row.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } });
 row.createSpan({ cls: 'todo-visually-hidden', text: 'List name' });
 const input = row.createEl('input', { cls: 'todo-list-name',
  attr: { type: 'text', 'aria-required': 'true', maxlength: '180', placeholder: 'List name' } });
 input.value = title;
 return { input, glyph };
}

export function listAppearancePicker(form: HTMLElement, glyph: HTMLElement, initial: ListAppearance = {}) {
 const fieldset = form.createEl('fieldset', { cls: 'todo-appearance' });
 fieldset.createEl('legend', { cls: 'todo-visually-hidden', text: 'List appearance' });
 fieldset.createDiv({ cls: 'todo-appearance-label', text: 'Color', attr: { 'aria-hidden': 'true' } });
 const swatches = fieldset.createDiv('todo-list-swatches');
 swatches.setAttribute('role', 'group');
 nameControl(swatches, 'List color');
 fieldset.createDiv({ cls: 'todo-appearance-label', text: 'Icon', attr: { 'aria-hidden': 'true' } });
 const grid = fieldset.createDiv('todo-icon-grid');
 grid.setAttribute('role', 'group');
 nameControl(grid, 'List icon');
 const gridLabel = grid.firstElementChild!;
 const pager = fieldset.createDiv('todo-icon-pager');
 const arrow = (label: string, icon: string) => {
  const button = pager.createEl('button', { cls: 'todo-icon-button', attr: { type: 'button' } });
  setIcon(button, icon); nameControl(button, label); return button;
 };
 const previous = arrow('Previous icon page', 'chevron-left');
 const pageLabel = pager.createSpan({ attr: { role: 'status' } });
 const next = arrow('Next icon page', 'chevron-right');
 const registered = getIconIds();
 const available = new Set([...registered, ...registered.map(id => id.replace(/^lucide-/, ''))]);
 let value = listAppearance(initial.color, initial.icon);
 const icons: (string | undefined)[] = [undefined, ...LIST_ICONS.filter(id => available.has(id))];
 if (value.icon && !icons.includes(value.icon)) icons.push(value.icon);
 let page = Math.max(0, Math.floor(icons.indexOf(value.icon) / PAGE_SIZE));
 const pageCount = Math.ceil(icons.length / PAGE_SIZE);
 const colorButtons = [undefined, ...LIST_COLORS].map(color => {
  const button = swatches.createEl('button', { cls: 'todo-list-swatch', attr: { type: 'button' } });
  const dot = button.createSpan({ cls: 'todo-list-marker todo-list-marker-dot', attr: { 'aria-hidden': 'true' } });
  if (color) dot.dataset.color = color;
  const name = color ? color[0]!.toUpperCase() + color.slice(1) : 'Default color';
  nameControl(button, name);
  if (!color) button.title = name; // The neutral swatch is otherwise indistinguishable from a custom choice.
  button.onclick = () => { value = { ...value, color }; update(); };
  return { color, button };
 });

 function update(): void {
  for (const element of [glyph, grid]) {
   if (value.color) element.dataset.color = value.color; else delete element.dataset.color;
  }
  setIcon(glyph, value.icon && available.has(value.icon) ? value.icon : DEFAULT_LIST_ICON);
  for (const { color, button } of colorButtons) button.setAttribute('aria-pressed', String(color === value.color));
  for (const button of Array.from(grid.querySelectorAll<HTMLButtonElement>('button'))) {
   button.setAttribute('aria-pressed', String((button.dataset.iconId || undefined) === value.icon));
  }
 }

 function render(): void {
  grid.replaceChildren(gridLabel);
  for (const icon of icons.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
   const name = icon ? icon.replace(/^lucide-/, '').replaceAll('-', ' ') : 'Reset icon';
   const button = grid.createEl('button', { attr: { type: 'button' } });
   button.dataset.iconId = icon ?? '';
   setIcon(button, icon && available.has(icon) ? icon : DEFAULT_LIST_ICON);
   // The native title is the only hover tooltip. The accessible name uses labelledby.
   nameControl(button, name); button.title = name;
   button.onclick = () => { value = { ...value, icon }; update(); };
  }
  previous.setAttribute('aria-disabled', String(page === 0));
  next.setAttribute('aria-disabled', String(page === pageCount - 1));
  pageLabel.setText((page + 1) + ' / ' + pageCount);
  pager.hidden = pageCount === 1;
  update();
 }
 previous.onclick = () => { if (page > 0) { page--; render(); } };
 next.onclick = () => { if (page < pageCount - 1) { page++; render(); } };
 render();
 return { element: fieldset, read: () => value, disable: (disabled: boolean) => { fieldset.disabled = disabled; } };
}
