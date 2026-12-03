import { bodyText, editBodyText } from './bodyText';
import { useAutoGrow } from './useAutoGrow';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { MarkdownPreview } from './MarkdownPreview';
import type { RenderMarkdown } from './MarkdownPreview';
export function MarkdownBodyField({ value, change, path, render, disabled }: { value: string; change: (value: string) => void; path: string; render: RenderMarkdown; disabled: boolean }) {
 const labelId = useId();
 const helpId = useId();
 const [separator, setSeparator] = useState('');
 const startEditing = () => { setSeparator(bodyText(value).separator); setEditing(true); };
 // A clean editor can refresh while open. Revalidate the hidden prefix before slicing.
 const prefix = value.startsWith(separator) ? separator : bodyText(value).separator;
 const [editing, setEditing] = useState(false);
 const input = useRef<HTMLTextAreaElement>(null);
 useAutoGrow(input, value, editing);
 useLayoutEffect(() => {
  if (!editing || !input.current) return;
  input.current.focus({ preventScroll: true });
  input.current.setSelectionRange(input.current.value.length, input.current.value.length);
 }, [editing]);
 return <section className="todo-description-field" aria-labelledby={labelId}><span id={labelId} className="todo-description-label">Description</span><span id={helpId} className="todo-visually-hidden">Press Enter to edit.</span>
  {editing ? <textarea ref={input} rows={1} aria-labelledby={labelId} value={value.slice(prefix.length)} disabled={disabled} placeholder="Add a description…" onChange={event => change(editBodyText(value, prefix, event.target.value))} onBlur={() => setEditing(false)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.currentTarget.blur(); } }} /> :
   <div className="todo-description-render" role="group" tabIndex={disabled ? -1 : 0} aria-labelledby={labelId} aria-describedby={helpId}
    onClick={event => { if (disabled || event.nativeEvent.composedPath().some(target => target !== event.currentTarget && target instanceof event.currentTarget.ownerDocument.defaultView!.HTMLElement && target.matches('a,button'))) return; startEditing(); }}
    onKeyDown={event => { if (!disabled && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); startEditing(); } }}>
    {value.trim() ? <MarkdownPreview text={value} path={path} render={render} /> : <span className="todo-muted">Add a description…</span>}
   </div>}
 </section>;
}
