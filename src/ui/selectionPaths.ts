import { renamedRoute } from './renamedRoute';

/** Keep the original checkbox key stable across file and folder moves. */
export function selectionPaths(paths: string[]) {
 const locations = new Map(paths.map(path => [path, path]));
 return {
  resolve(path: string): string { return locations.get(path) ?? path; },
  rename(oldPath: string, newPath: string): boolean {
   let changed = false;
   for (const [key, path] of locations) {
    const next = renamedRoute(path, oldPath, newPath);
    if (next === path) continue;
    locations.set(key, next);
    changed = true;
   }
   return changed;
  },
 };
}
