import type { PickRepeat } from './RepeatField';
import { repeatLabel } from './RepeatField';
import { suggestCaptureDate } from '../domain/captureDate';
import { parseEnglishPhrase } from '../domain/englishCapture';
import { parseCzechPhrase } from '../domain/czechCapture';
import { localDate } from '../domain/task';
import type { RepeatRule } from '../domain/recurrence';
import { NamedButton } from './NamedButton';
import { ImportantButton } from './ImportantButton';
import { Icon } from './Icon';
import type { Ref } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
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
}

export function TaskForm({ snapshot, initial, saving, save, cancel, pickSelection, store, dateActions, pickRepeat, titleInput, suggestDates, showCancelButton = true }: {
 titleInput?: Ref<HTMLInputElement>; store: TaskStore; snapshot: Snapshot; initial: Pick<NewTask, 'due' | 'lists' | 'important' | 'repeatRule'> & Partial<Pick<NewTask, 'related'>>; saving: boolean;
 save: (input: NewTask) => Promise<void>; cancel: () => void;
 showCancelButton?: boolean;
} & TaskFormControls) {
 const formId = useId(); const form = useRef<HTMLFormElement>(null);
 useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
 const [title, setTitle] = useState(''); const [due, setDue] = useState(initial.due || ''); const [important, setImportant] = useState(initial.important === true);
 const [rule, setRule] = useState<RepeatRule | undefined>(initial.repeatRule);
 const today = localDate();
 const enabled = suggestDates?.() ?? true;
 const suggestion = enabled ? suggestCaptureDate(title, today, parseEnglishPhrase, parseCzechPhrase) : undefined;
 const [lists, setLists] = useState<string[]>(initial.lists); const [related, setRelated] = useState<string[]>(initial.related ?? []);
 useEffect(() => store.watchRenames((oldPath, newPath) => {
  setLists(current => [...new Set(current.map(path => renamedRoute(path, oldPath, newPath)))]);
  setRelated(current => [...new Set(current.map(path => renamedRoute(path, oldPath, newPath)))]);
 }), [store]);
 const listTitle = snapshot.lists.find(list => list.path === lists[0])?.title || 'Missing list';
 return <form ref={form} className="todo-quick-add" aria-labelledby={formId} onKeyDown={event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || saving) return;
  event.preventDefault();
  event.stopPropagation();
  cancel();
 }} onSubmit={event => { event.preventDefault(); if (saving || !title.trim()) return; void save({ title, important, due: due || undefined, repeatRule: rule, lists, related }); }}>
  <span id={formId} className="todo-visually-hidden">New task</span><div className="todo-quick-title-row"><span id={formId + "-name"} className="todo-visually-hidden">Task name</span><input className="todo-quick-title" aria-labelledby={formId + "-name"} ref={titleInput} value={title} maxLength={180} aria-required="true" disabled={saving} placeholder="What would you like to do?" onChange={event => setTitle(event.target.value)} />{showCancelButton && <NamedButton type="button" className="todo-icon-button" label="Cancel new task" onClick={cancel} disabled={saving}><Icon name="close"/></NamedButton>}</div>
  <div className="todo-quick-options"><ImportantButton value={important} disabled={saving} label="Important new task" toggle={() => setImportant(current => !current)} /><DateField value={due} change={value => {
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
   <NamedButton type="button" className="todo-property-action" data-empty={!related.length} disabled={saving} label="Choose notes" aria-haspopup="dialog" onClick={event => pickSelection({ title: 'Choose notes', choices: snapshot.notes, selected: related, apply: setRelated }, event.currentTarget)}><Icon name="link"/><span className="todo-notes-summary">{related.length ? related.length + (related.length === 1 ? ' note' : ' notes') : 'Notes'}</span>{related.length > 0 && <span className="todo-compact-count">{related.length}</span>}</NamedButton>

  </div>
  <div className="todo-quick-footer"><button type="submit" className="mod-cta todo-quick-submit" disabled={saving || !title.trim()}>{saving ? 'Saving...' : 'Add'}</button></div>
  {suggestion && <button type="button" className="todo-quiet-button todo-capture-suggestion" disabled={saving} onClick={() => {
   setTitle(suggestion.title);
   setDue(suggestion.due);
   setRule(previous => suggestion.rule ?? (previous && { ...previous, anchor: suggestion.due }));
  }}>Use {suggestion.phrase} · {suggestion.due}</button>}
 </form>;
}
