import { SMART_PREFIX, renameSmartListSource } from '../domain/smartList.ts';
import { EMBEDDED_SMART_PREFIX } from '../domain/noteTaskBlock.ts';
import { isSmartView, NOTE_SCOPE } from '../domain/task.ts';

// Workspace routes use vault paths. Folder renames also affect descendant Lists.
export function renamedRoute(route: string, oldPath: string, newPath: string): string {
 for (const prefix of [SMART_PREFIX, EMBEDDED_SMART_PREFIX]) {
  if (route.startsWith(prefix)) return prefix + renameSmartListSource(route.slice(prefix.length), oldPath, newPath);
 }
 if (route.startsWith(NOTE_SCOPE) && route.slice(NOTE_SCOPE.length).endsWith('.md')) {
  const path = route.slice(NOTE_SCOPE.length);
  if (path === oldPath) return NOTE_SCOPE + newPath;
  if (path.startsWith(oldPath + '/')) return NOTE_SCOPE + newPath + path.slice(oldPath.length);
 }
 if (isSmartView(route) || route === 'search') return route;
 if (route === oldPath) return newPath;
 return route.startsWith(oldPath + '/') ? newPath + route.slice(oldPath.length) : route;
}
