import { Platform } from 'obsidian';
import { useId, useMemo, useRef, useState } from 'react';
import { labelChoices, matchChoices } from './choiceLabels';
import type { NoteChoice } from './NotePicker';
import type { ListAppearance } from '../domain/listAppearance';
import { ListMarker } from './ListMarker';

export interface SelectionRequest {
 title: string;
 choices: (NoteChoice & ListAppearance)[];
 listIcons?: boolean;
 single?: boolean;
 requireSelection?: boolean;
 selected: string[];
 apply: (paths: string[]) => void | Promise<boolean>;
}
export type PickSelection = (request: SelectionRequest, anchor: HTMLElement) => void;

export function SelectionPicker({ request, onApplied, paths }: {
 request: SelectionRequest;
 onApplied: () => void;
 paths?: ReadonlyMap<string, string>;
}) {
 const [selected, setSelected] = useState(request.selected);
 const [query, setQuery] = useState('');
 const [pending, setPending] = useState(false);
 const [error, setError] = useState('');
 const submitting = useRef(false);
 const id = useId();
 const choices = useMemo(() => {
  const byPath = new Map(request.choices.map(choice => [choice.path, choice]));
  for (const path of request.selected) {
   if (!byPath.has(path)) byPath.set(path, { path, title: path, context: 'Unresolved link' });
  }
  return labelChoices([...byPath.values()].map(choice => ({
   ...choice, key: choice.path, path: paths?.get(choice.path) ?? choice.path,
  })));
 }, [request, paths]);
 const matches = useMemo(() => matchChoices(choices, query), [choices, query]);
 const results = useRef<HTMLDivElement>(null);
 const checked = new Set(selected);
 const apply = async (paths: string[]) => {
  if (submitting.current || (request.requireSelection && !paths.length)) return;
  submitting.current = true;
  setPending(true);
  setError('');
  try {
   if (await request.apply(paths) !== false) onApplied();
   else setError('Could not save. Reopen the task to review its current lists.');
  } catch (reason) {
   setError(reason instanceof Error ? reason.message : String(reason));
  } finally {
   submitting.current = false;
   setPending(false);
  }
 };
 const optionContent = ({ choice, ambiguous }: (typeof matches)[number]) => <>
  {request.listIcons && <ListMarker icon={choice.icon} color={choice.color}/>}
  <span>{choice.title}{(choice.context || ambiguous) &&
   <small>{[choice.context, ambiguous ? choice.path : undefined].filter(Boolean).join(' · ')}</small>}</span>
 </>;

 return <form className="todo-selection-picker" onSubmit={event => {
  event.preventDefault();
  if (request.single) {
   const first = matches[0];
   if (first) void apply([first.choice.key]);
  } else void apply(selected);
 }}>
  <label className="todo-visually-hidden" htmlFor={id}>Search</label>
  <input id={id} autoFocus={!Platform.isMobile} type="search" placeholder="Search..." disabled={pending}
   onKeyDown={event => {
    if (event.key === 'Enter' && (!request.single || event.nativeEvent.isComposing)) event.preventDefault();
    if (event.key === 'ArrowDown' && request.single && !event.nativeEvent.isComposing &&
        !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
     event.preventDefault();
     event.currentTarget.form?.querySelector<HTMLButtonElement>('.todo-picker-option')?.focus();
    }
   }}
   value={query} onChange={event => {
    setQuery(event.target.value);
    if (results.current) results.current.scrollTop = 0;
   }} />
  <div ref={results} className="todo-picker-options" onKeyDown={event => {
   if (!request.single || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || event.nativeEvent.isComposing ||
       event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
   const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.todo-picker-option'));
   const index = options.findIndex(option => option === event.target);
   if (index < 0) return;
   event.preventDefault();
   const next = options[index + (event.key === 'ArrowDown' ? 1 : -1)];
   if (next) next.focus();
   else if (event.key === 'ArrowUp') event.currentTarget.closest('form')?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
  }}>
   {matches.map(item => {
    const { choice } = item;
    if (request.single) return <button type="button" key={choice.key} className="todo-picker-option" disabled={pending} onClick={() => { void apply([choice.key]); }}>
     {optionContent(item)}
    </button>;
    return <label key={choice.key}>
    <input type="checkbox" disabled={pending} checked={checked.has(choice.key)} onChange={event => {
     const checked = event.target.checked;
     setSelected(current => checked ? [...current, choice.key] : current.filter(path => path !== choice.key));
    }} />
    {optionContent(item)}
   </label>;
   })}
   {!matches.length && <p className="todo-muted">No matches</p>}
  </div>
  {error && <p className="todo-picker-error" role="alert">{error}</p>}
  {!request.single && <div className="todo-dialog-actions">
   <button type="submit" className="mod-cta" disabled={pending || (request.requireSelection && !selected.length)}>{pending ? 'Saving…' : 'Apply'}</button>
  </div>}
 </form>;
}
