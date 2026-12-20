import type { PickRepeat } from './RepeatField';
import { repeatLabel } from './RepeatField';
import { suggestCaptureDate } from '../domain/captureDate';
import { parseEnglishPhrase } from '../domain/englishCapture';
import { parseCzechPhrase } from '../domain/czechCapture';
import { localDate, STATUS_LABELS } from '../domain/task';
import type { RepeatRule } from '../domain/recurrence';
import { NamedButton } from './NamedButton';
import { ImportantButton } from './ImportantButton';
import { Icon } from './Icon';
import type { RefObject } from 'react';
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { DATE_LOCALE } from './dateLocale';
import { renamedRoute } from './renamedRoute';
import { DateField } from './DateField';
import type { DateActions } from './DateField';
import type { PickSelection } from './SelectionPicker';
import type { NewTask, Snapshot, TaskStore } from '../domain/task';
export interface TaskFormControls {
 pickSelection: PickSelection;
 dateActions: DateActions;
 pickRepeat: PickRepeat;
 suggestDates?: () => boolean;
 keepAdding?: () => boolean;
 bindAddShortcut?: (input: HTMLInputElement, save: (event: KeyboardEvent) => boolean) => () => void;
}

const shortSuggestionDate = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short' });
const fullSuggestionDate = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });

export function TaskForm({ snapshot, initial, saving, save, cancel, pickSelection, store, dateActions, pickRepeat, titleInput, suggestDates, keepAdding, bindAddShortcut, originLabel, showCancelButton = true }: {
 titleInput: RefObject<HTMLInputElement | null>; store: TaskStore; snapshot: Snapshot; initial: Pick<NewTask, 'todoPlanned' | 'due' | 'lists' | 'important' | 'repeatRule' | 'status'> & Partial<Pick<NewTask, 'related' | 'title'>>; saving: boolean;
 save: (input: NewTask, keepOpen: boolean) => Promise<boolean>; cancel: () => void;
 showCancelButton?: boolean; originLabel?: string;
} & TaskFormControls) {
 const submitting = useRef(false);
 const composing = useRef(false);
 const [compositionActive, setCompositionActive] = useState(false);
 const suggestionButton = useRef<HTMLButtonElement>(null);
 const formId = useId(); const form = useRef<HTMLFormElement>(null);
 useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
 const [title, setTitle] = useState(initial.title ?? ''); const [due, setDue] = useState(initial.due || ''); const [important, setImportant] = useState(initial.important === true);
 const [rule, setRule] = useState<RepeatRule | undefined>(initial.repeatRule);
 const today = localDate();
 const [plannedOverride, setPlanned] = useState<string>();
 const planned = plannedOverride ?? (initial.todoPlanned ? today : '');
 const enabled = suggestDates?.() ?? true;
 const suggestion = useMemo(() => enabled && !compositionActive
  ? suggestCaptureDate(title, today, parseEnglishPhrase, parseCzechPhrase) : undefined, [enabled, compositionActive, title, today]);
 const [lists, setLists] = useState<string[]>(initial.lists); const [related, setRelated] = useState<string[]>(initial.related ?? []);
 useEffect(() => store.watchRenames((oldPath, newPath) => {
  setLists(current => [...new Set(current.map(path => renamedRoute(path, oldPath, newPath)))]);
  setRelated(current => [...new Set(current.map(path => renamedRoute(path, oldPath, newPath)))]);
 }), [store]);
 async function submit(keepOpen: boolean): Promise<void> {
  if (saving || composing.current || submitting.current || !title.trim()) return;
  submitting.current = true;
  try {
   // Keep the text field active during the write, including on touch keyboards.
   if (keepOpen) titleInput.current?.focus();
   const saved = await save({ title, ...(planned && { todoPlanned: planned }), ...(initial.status && { status: initial.status }), important, due: due || undefined, repeatRule: rule, lists, related }, keepOpen);
   if (!saved || !keepOpen || !form.current) return;
   setTitle('');
   setImportant(initial.important === true);
   setRule(initial.repeatRule && due ? { ...initial.repeatRule, anchor: due } : undefined);
  } finally {
   submitting.current = false;
  }
 }
 function addAndContinue(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || composing.current || event.key !== 'Enter' ||
      !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return false;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) void submit(true);
  return true;
 }
 const addThroughHost = useEffectEvent(addAndContinue);
 useEffect(() => {
  const input = titleInput.current;
  return input ? bindAddShortcut?.(input, event => addThroughHost(event)) : undefined;
 }, [bindAddShortcut, titleInput]);
 const listTitle = snapshot.lists.find(list => list.path === lists[0])?.title || 'Missing list';
 const noteSummary = related.length === 1
  ? snapshot.notes.find(note => note.path === related[0])?.title ?? related[0]?.split('/').pop()?.replace(/\.md$/iu, '') ?? '1 note'
  : related.length ? related.length + ' notes' : 'Notes';
 return <form ref={form} className="todo-quick-add" aria-labelledby={formId} onKeyDown={event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || composing.current || saving) return;
  event.preventDefault();
  event.stopPropagation();
  cancel();
 }} onSubmit={event => { event.preventDefault(); void submit(keepAdding?.() ?? false); }}>
  <span id={formId} className="todo-visually-hidden">New task</span>
  {originLabel && <p className="todo-quick-origin todo-muted" id={formId + '-origin'} role="status">Draft from {originLabel}</p>}
  <div className="todo-quick-title-row"><span id={formId + "-name"} className="todo-visually-hidden">Task name</span><input className="todo-quick-title"
   aria-describedby={[originLabel && formId + '-origin', initial.status && formId + '-status', suggestion && formId + '-suggestion'].filter(Boolean).join(' ') || undefined}
   onCompositionStart={() => { composing.current = true; setCompositionActive(true); }}
   onCompositionEnd={() => { composing.current = false; setCompositionActive(false); }}
   onKeyDown={event => {
    if (composing.current || event.nativeEvent.isComposing) return;
    if (addAndContinue(event.nativeEvent)) { event.stopPropagation(); return; }
    if (event.key !== 'ArrowDown' || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey ||
        !suggestionButton.current || suggestionButton.current.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    suggestionButton.current.focus();
   }}
   aria-labelledby={formId + "-name"} aria-keyshortcuts="Control+Enter Meta+Enter" ref={titleInput} value={title} maxLength={180} aria-required="true" readOnly={saving} placeholder={initial.status === 'in-progress' ? 'Task name' : 'What would you like to do?'} onChange={event => setTitle(event.target.value)} />
   {initial.status && <span className={initial.status === 'in-progress' ? 'todo-new-status todo-muted' : 'todo-new-status todo-visually-hidden'}
    data-status={initial.status} id={formId + '-status'}>{STATUS_LABELS[initial.status]}</span>}
   {showCancelButton && <NamedButton type="button" className="todo-icon-button todo-glyph-close-button" label="Cancel new task" onClick={cancel} disabled={saving}><Icon name="close"/></NamedButton>}</div>
  <div className="todo-quick-options"><ImportantButton value={important} disabled={saving} label="Important new task" toggle={() => setImportant(current => !current)} /><DateField value={due} planning={{ value: planned, change: setPlanned }} change={value => {
   setDue(value);
   if (!value) {
    setRule(undefined);
   }
   else if (rule) setRule({ ...rule, anchor: value });
  }} disabled={saving} actions={dateActions}/>
   <NamedButton type="button" className="todo-property-action todo-repeat-trigger" label={rule ? 'Repeat: ' + repeatLabel(rule) : 'Set repeat'} data-empty={!rule}
    aria-haspopup="dialog" onClick={event => pickRepeat({ rule, due: due || undefined, apply: (next, date) => {
     setRule(next ?? undefined); setDue(date ?? '');
    } }, event.currentTarget)} disabled={saving}><Icon name="repeat"/>{rule && <span>{repeatLabel(rule)}</span>}</NamedButton>
   <NamedButton type="button" className="todo-property-action todo-membership-summary" data-empty={!lists.length} disabled={saving} label="Choose lists" aria-haspopup="dialog" onClick={event => pickSelection({ title: 'Choose lists', listIcons: true, choices: snapshot.lists.filter(list => !list.archived || lists.includes(list.path)), selected: lists, apply: setLists }, event.currentTarget)}><Icon name="list"/><span className="todo-summary-name">{lists.length ? listTitle : 'Lists'}</span>{lists.length > 1 && <span className="todo-summary-more">+{lists.length - 1}</span>}{lists.length > 0 && <span className="todo-compact-count">{lists.length}</span>}</NamedButton>
   <NamedButton type="button" className="todo-property-action" data-empty={!related.length} disabled={saving} label="Choose notes" aria-describedby={formId + '-notes-summary'} aria-haspopup="dialog" onClick={event => pickSelection({ title: 'Choose notes', choices: snapshot.notes, selected: related, apply: setRelated }, event.currentTarget)}><Icon name="link"/><span id={formId + '-notes-summary'} className="todo-notes-summary">{noteSummary}</span>{related.length > 0 && <span className="todo-compact-count">{related.length}</span>}</NamedButton>

  </div>
  <div className="todo-quick-footer"><button type="submit" className="mod-cta todo-quick-submit" disabled={saving || !title.trim()}>{saving ? 'Saving...' : 'Add'}</button></div>
   {suggestion && <button type="button" ref={suggestionButton} className="todo-quiet-button todo-capture-suggestion" disabled={saving} onClick={() => {
    titleInput.current?.focus();
    setTitle(suggestion.title);
    setDue(suggestion.due);
    setRule(previous => suggestion.rule ?? (previous && { ...previous, anchor: suggestion.due }));
   }} id={formId + '-suggestion'}>
    <span>{suggestion.rule ? 'Set repeat ' + repeatLabel(suggestion.rule) : due && due !== suggestion.due ? 'Replace due date' : 'Set due date'} · {(
     suggestion.due.slice(0, 4) === today.slice(0, 4) ? shortSuggestionDate : fullSuggestionDate
    ).format(new Date(suggestion.due + 'T12:00:00'))}</span>
   </button>}
 </form>;
}
