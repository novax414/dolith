import { useLayoutEffect, useRef, useState } from 'react';
import { SPLIT_VIEW_MIN } from './detailPaneWidth';
export function usePaneLayout() {
 const root = useRef<HTMLDivElement>(null);
 const [width, setWidth] = useState(320);
 useLayoutEffect(() => {
  const element = root.current;
  if (!element) return;
  // Measure the leaf border box. Its scrollport can gain or lose a scrollbar as the layout changes.
  const leaf = element.closest<HTMLElement>('.obsidian-todo-view') ?? element;
  const measure = () => setWidth(Math.round(leaf.getBoundingClientRect().width));
  const observer = new element.ownerDocument.defaultView!.ResizeObserver(measure);
  measure();
  observer.observe(leaf, { box: 'border-box' });
  return () => observer.disconnect();
 }, []);
 return { root, width, wide: width >= SPLIT_VIEW_MIN, density: width < 160 ? 'tiny' : width < 280 ? 'tight' : 'normal' };
}
