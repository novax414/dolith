import { setIcon } from 'obsidian';
import { useLayoutEffect, useRef } from 'react';
import type { ListAppearance } from '../domain/listAppearance';

export function ListMarker({ icon, color }: ListAppearance) {
 const glyph = useRef<HTMLSpanElement>(null);
 useLayoutEffect(() => {
  const element = glyph.current;
  if (!element) return;
  element.replaceChildren();
  setIcon(element, icon ?? 'list');
  if (!element.hasChildNodes() && icon) setIcon(element, 'list');
 }, [icon]);
 return <span ref={glyph} className="todo-list-marker todo-choice-marker" data-color={color} aria-hidden="true"/>;
}
