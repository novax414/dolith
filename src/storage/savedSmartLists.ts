import type { App } from 'obsidian';
import { listAppearance } from '../domain/listAppearance.ts';
import type { ListAppearance } from '../domain/listAppearance.ts';
import { parseSmartList, renameSmartListSource, SMART_PREFIX } from '../domain/smartList.ts';
import { readOrder } from '../domain/manualOrder.ts';
import { LIST_ORDER_KEY, smartListKey } from '../domain/listNavigation.ts';
import type { ManagedList } from '../domain/listNavigation.ts';

type LocalPreferences = Pick<App, 'loadLocalStorage' | 'saveLocalStorage'>;

const storageKey = 'dolith-smart-lists';
const appearanceKey = 'dolith-smart-list-appearance';
const archiveKey = 'dolith-archived-smart-lists';
export const VIEW_PREFERENCES_KEY = 'obsidian-todo.view-preferences.v1';

export function savedAppearances(app: LocalPreferences): Map<string, ListAppearance> {
 const raw: unknown = app.loadLocalStorage(appearanceKey);
 const result = new Map<string, ListAppearance>();
 if (Array.isArray(raw)) for (const entry of raw) {
  if (!Array.isArray(entry) || typeof entry[0] !== 'string' || entry[0].length > 2048) continue;
  const appearance = listAppearance(entry[1], entry[2]);
  if (appearance.icon || appearance.color) result.set(entry[0], appearance);
 }
 return result;
}

export function savedFilters(app: LocalPreferences): string[] {
 const data: unknown = app.loadLocalStorage(storageKey);
 return Array.isArray(data) ? data.filter((entry): entry is string =>
  typeof entry === 'string' && !!parseSmartList(entry)) : [];
}

export function removeSavedSmartList(app: LocalPreferences, source: string): void {
 const saved = savedFilters(app);
 if (!saved.includes(source)) throw new Error('This smart list changed. Reopen its menu before removing it.');
 const appearances = savedAppearances(app);
 appearances.delete(source);
 rewriteReferences(app, new Map([[source, undefined]]));
 app.saveLocalStorage(storageKey, saved.filter(item => item !== source));
 app.saveLocalStorage(appearanceKey, [...appearances].map(([key, { color, icon }]) => [key, color, icon]));
}

export function retargetSavedSmartLists(app: LocalPreferences, oldPath: string, newPath: string): boolean {
 const saved = savedFilters(app);
 const rewrites = new Map(saved.map(source => [source, renameSmartListSource(source, oldPath, newPath)]));
 if (!saved.some(source => rewrites.get(source) !== source)) return false;
 const appearances = savedAppearances(app);
 const next = saved.map(source => rewrites.get(source) ?? source);
 const nextAppearances = new Map([...appearances].map(([source, appearance]) => [rewrites.get(source) ?? source, appearance]));
 rewriteReferences(app, rewrites);
 app.saveLocalStorage(storageKey, [...new Set(next)]);
 app.saveLocalStorage(appearanceKey, [...nextAppearances].map(([key, { color, icon }]) => [key, color, icon]));
 return true;
}

export function savedSmartListForScope(app: LocalPreferences, scope: string): Extract<ManagedList, { kind: 'smart' }> | undefined {
 if (!scope.startsWith(SMART_PREFIX)) return undefined;
 const source = scope.slice(SMART_PREFIX.length);
 const filter = parseSmartList(source);
 if (!filter || !savedFilters(app).includes(source)) return undefined;
 return { kind: 'smart', source, title: filter.name, archived: archivedSmartLists(app).has(source) };
}

export function archivedSmartLists(app: LocalPreferences): ReadonlySet<string> {
 return new Set(readOrder(app.loadLocalStorage(archiveKey)));
}

export function setSmartListArchived(app: LocalPreferences, source: string, archived: boolean): void {
 if (!savedFilters(app).includes(source)) throw new Error('This list changed. Reopen its menu before updating it.');
 const next = new Set(archivedSmartLists(app));
 if (archived) next.add(source); else next.delete(source);
 app.saveLocalStorage(archiveKey, [...next]);
}

const savedSmartViewKey = (source: string): string => 'scope:' + smartListKey(source);

function rewriteViewPreferences(app: LocalPreferences, rewrites: ReadonlyMap<string, string | undefined>): void {
 const raw: unknown = app.loadLocalStorage(VIEW_PREFERENCES_KEY);
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
 const previous = new Map<string, unknown>(Object.entries(raw));
 const updated = new Map(previous);
 const retained = new Set<string>();
 const destinations = new Set<string>();
 let changed = false;
 for (const [source, replacement] of rewrites) {
  const key = savedSmartViewKey(source);
  if (replacement === source) retained.add(key);
  else if (updated.delete(key)) changed = true;
 }
 for (const [source, replacement] of rewrites) {
  if (replacement === undefined || replacement === source) continue;
  const oldKey = savedSmartViewKey(source), newKey = savedSmartViewKey(replacement);
  destinations.add(newKey);
  if (previous.has(oldKey) && !retained.has(newKey)) {
   // Keep the live layout over an orphaned value for the destination.
   // For converging edits, the first saved list with a layout wins.
   updated.set(newKey, previous.get(oldKey));
   retained.add(newKey);
  }
 }
 for (const key of destinations) {
  if (!retained.has(key) && updated.delete(key)) changed = true;
 }
 if (changed) app.saveLocalStorage(VIEW_PREFERENCES_KEY, Object.fromEntries(updated));
}

// A saved filter source is also its route. Keep local preferences with it on edits.
function rewriteReferences(app: LocalPreferences, rewrites: ReadonlyMap<string, string | undefined>): void {
 rewriteViewPreferences(app, rewrites);
 const rewrite = (key: string) => rewrites.has(key) ? rewrites.get(key) : key;
 const valid = (key: string | undefined): key is string => key !== undefined;
 const archived = [...archivedSmartLists(app)];
 const nextArchived = [...new Set(archived.map(rewrite).filter(valid))];
 if (archived.some((key, index) => nextArchived[index] !== key)) app.saveLocalStorage(archiveKey, nextArchived);
 const order = readOrder(app.loadLocalStorage(LIST_ORDER_KEY));
 const nextOrder = [...new Set(order.map(key => {
  if (!key.startsWith(SMART_PREFIX)) return key;
  const source = rewrite(key.slice(SMART_PREFIX.length));
  return source === undefined ? undefined : smartListKey(source);
 }).filter(valid))];
 if (order.some((key, index) => nextOrder[index] !== key)) app.saveLocalStorage(LIST_ORDER_KEY, nextOrder);
}

export function saveSmartList(app: LocalPreferences, source: string, style: ListAppearance, original?: string): void {
 const saved = savedFilters(app);
 const index = original === undefined ? saved.length : saved.indexOf(original);
 if (index < 0) throw new Error('This list changed. Reopen it before saving.');
 const next = [...saved];
 next.splice(index, original === undefined ? 0 : 1, source);
 const appearances = savedAppearances(app);
 if (original !== undefined) {
  appearances.delete(original);
  if (original !== source) rewriteReferences(app, new Map([[original, source]]));
 }
 if (style.icon || style.color) appearances.set(source, style);
 app.saveLocalStorage(storageKey, next);
 app.saveLocalStorage(appearanceKey, [...appearances].map(([key, { color, icon }]) => [key, color, icon]));
}