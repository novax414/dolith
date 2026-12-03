import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { registerRowReorder } from './registerRowReorder';

export function ManualTaskGroup({ rows, disabled, move }: {
 rows: { key: string; content: ReactNode }[];
 disabled: boolean;
 move: (from: string, to: string, after: boolean) => void;
}) {
 const root = useRef<HTMLDivElement>(null);
 const onMove = useRef(move);
 useEffect(() => { onMove.current = move; }, [move]);
 useEffect(() => {
  const element = root.current;
  if (element && !disabled) return registerRowReorder(element, (...args) => onMove.current(...args), true);
  return undefined;
 }, [disabled]);

 return <div ref={root} className="todo-manual-group">
  {rows.map(row => <div key={row.key} className="todo-manual-row" data-order-key={row.key}
   data-task-reorder={!disabled || undefined}>{row.content}</div>)}
 </div>;
}
