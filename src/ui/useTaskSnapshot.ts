import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LatestRead } from '../application/LatestRead';
import type { DetailEditor } from '../application/DetailEditor';
import type { Snapshot, TaskStore } from '../domain/task';

const EMPTY: Snapshot = { tasks: [], lists: [], notes: [], issues: [] };
type ViewSnapshot = { snapshot: Snapshot; loaded: boolean; loadError: string };

export function useTaskSnapshot(store: TaskStore, editor: DetailEditor) {
 const [state, setState] = useState<ViewSnapshot>({ snapshot: EMPTY, loaded: false, loadError: '' });
 const refreshRef = useRef<(immediate: boolean) => Promise<void>>(async () => undefined);
 const refresh = useCallback((immediate = false) => refreshRef.current(immediate), []);
 useEffect(() => {
  const reader = new LatestRead(() => store.snapshot());
  let active = true;
  refreshRef.current = immediate => reader.refresh(snapshot => {
   const commit = () => setState({ snapshot, loaded: true, loadError: '' });
   if (immediate) flushSync(commit); else commit();
   editor.reconcilePaths(snapshot.tasks);
   // Removed notes may stay open for comparison; their edits still check the source.
   void editor.refreshSelected().catch(() => undefined);
  });
  const reload = () => {
   void refresh().catch((reason: unknown) => {
    if (active) setState(current => ({ ...current, loadError: String(reason) }));
   });
  };
  const unwatch = store.watch(reload);
  reload();
  return () => {
   active = false;
   reader.dispose();
   unwatch();
  };
 }, [store, editor, refresh]);
 return { ...state, refresh };
}
