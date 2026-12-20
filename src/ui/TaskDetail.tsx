import { DATE_LOCALE } from './dateLocale';
import { dueChangeError } from '../domain/task';
import { STATUS_LABELS, TASK_STATUSES } from '../domain/task';
import type { TaskStatus } from '../domain/task';
import { StepsField } from './StepsField';
import { stepsBlock, updateDescription } from '../domain/steps';
import type { PickRepeat } from './RepeatField';
import { RepeatField } from './RepeatField';
import { Icon } from './Icon';
import { OptionMenu } from './OptionMenu';
import { NamedButton } from './NamedButton';
import type { DateActions } from './DateField';
import { ImportantButton } from './ImportantButton';
import { useId, useRef, useState } from 'react';
import type { Ref } from 'react';
import { useAutoGrow } from './useAutoGrow';
import { DateField } from './DateField';
import { MarkdownBodyField } from './MarkdownBodyField';
import type { RenderMarkdown } from './MarkdownPreview';
import type { TaskEdit } from '../domain/taskDocument';
import type { EditIntent } from '../application/DetailEditor';
import type { Snapshot } from '../domain/task';
import type { PickSelection } from './SelectionPicker';
import type { DetailDraft } from '../application/detailSession';
const createdDate = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'medium' });

export function TaskDetail({ changeStatus, draft, snapshot, saving, change, flush, commitTitle, back, openNote, pickSelection, renderMarkdown, actions, dateActions, pickRepeat, pending, failure, retry, discardEdits, backRef }: {
 changeStatus: (value: TaskStatus) => void;
 pending: boolean; failure?: string; retry: () => void; discardEdits: () => void; backRef?: Ref<HTMLButtonElement>;
 dateActions: DateActions; pickRepeat: PickRepeat;
 actions: (event: MouseEvent) => void;
 renderMarkdown: RenderMarkdown; draft: DetailDraft; snapshot: Snapshot; saving: boolean;
 change: (intent: EditIntent, immediate?: boolean) => void; flush: () => void; back: () => void; openNote: (path: string) => void; pickSelection: PickSelection;
 commitTitle: (title: string) => void;
}) {
 const { edit, document } = draft;
 const labelId = useId();
 const [dateError, setDateError] = useState('');
 const titleInput = useRef<HTMLTextAreaElement>(null);
 const titleAtFocus = useRef('');
 useAutoGrow(titleInput, edit.title);
 const patch = (value: Partial<TaskEdit>) => change(value,true);
 const ambiguous = (path: string, field: 'lists' | 'related') => edit[field].some(other => other !== path && name(other) === name(path));
 const name = (path: string) => snapshot.lists.find(item => item.path === path)?.title || snapshot.notes.find(item => item.path === path)?.title || path;

 return <form className="todo-editor todo-detail" data-has-created={!!document.task.createdAt} aria-labelledby={labelId} onSubmit={event => { event.preventDefault(); flush(); }} onBlur={flush}>
  <span id={labelId} className="todo-visually-hidden">Task details</span><header className="todo-detail-toolbar"><button type="button" ref={backRef} className="todo-quiet-button" disabled={saving} onClick={back}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Tasks</button><div className="todo-actions"><ImportantButton value={edit.important ?? document.task.important ?? false} disabled={saving} label="Important task" toggle={() => change(current=>({important:!(current.important ?? document.task.important ?? false)}),true)} />
   <NamedButton type="button" className="todo-icon-button" label="Task actions" disabled={saving} onClick={event => actions(event.nativeEvent)}><Icon name="more"/></NamedButton>
  </div></header>
  <label className="todo-title-label"><span className="todo-visually-hidden">Task name</span><textarea ref={titleInput} rows={1} className="todo-detail-title" value={edit.title} aria-required="true" maxLength={180} disabled={saving} placeholder="Task name"
   onFocus={event => { titleAtFocus.current = event.currentTarget.value.trim(); }}
   onBlur={event => {
    const title = event.currentTarget.value.trim();
    if (title && title !== titleAtFocus.current) commitTitle(title);
   }}
   onKeyDown={event => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
   }} onChange={event => change({ title: event.target.value.replace(/[\r\n]+/g, ' ') })} /></label>
  {pending && <span className="todo-visually-hidden" role="status">Saving changes...</span>}
  {failure && <div className="todo-error">
   <div role="alert">{failure}</div>
   <div className="todo-detail-error-actions">
    <button type="button" disabled={saving || pending} onClick={retry}>Retry saving</button>
    <button type="button" className="todo-quiet-button" disabled={saving || pending} onClick={discardEdits}>Discard unsaved edits…</button>
   </div>
  </div>}
  <div className="todo-detail-properties">
   <div className="todo-property-row todo-status-field"><span className="todo-property-label">Status</span>
    <OptionMenu name="Status" tone={document.task.status} value={document.task.status} disabled={saving} change={changeStatus}
     options={TASK_STATUSES.map(value => ({ value, label: value === 'done' && document.task.repeatRule && document.task.status !== 'done' ? 'Done · this occurrence' : STATUS_LABELS[value] }))}/>
   </div><div className="todo-property-row"><span className="todo-property-label">Due date</span><DateField actions={dateActions} value={edit.due} disabled={saving} change={due => {
    const error = dueChangeError({ ...document.task, repeatRule: edit.repeatRule ?? undefined }, due || undefined);
    setDateError(error ?? '');
    if (!error) patch({ due: due || undefined });
   }} />
   </div>
   {dateError && <p role="alert">{dateError}</p>}
   <div className="todo-property-row"><span className="todo-property-label">Planned for</span><DateField field="Planned for" actions={dateActions} value={edit.todoPlanned} disabled={saving} change={date => patch({ todoPlanned: date || undefined })} /></div>
   <RepeatField pickRepeat={pickRepeat} rule={edit.repeatRule ?? undefined} due={edit.due} history={document.task.occurrences ?? []} disabled={saving} apply={(repeatRule, due) => { setDateError(''); patch({ repeatRule, due }); }} />
   {(['lists', 'related'] as const).map(field => <div className="todo-property-row" key={field}><span className="todo-property-label">{field === 'lists' ? 'Lists' : 'Notes'}</span><div className="todo-selections">
    {edit[field].map((path, index) => <span className="todo-selection" key={path + index}><button type="button" className="todo-selection-name" onClick={() => openNote(path)}>{name(path)}{ambiguous(path, field) && <small className="todo-selection-path">{path}</small>}</button><span className="todo-visually-hidden" id={labelId + field + index}>{(field === 'lists' ? 'Remove from list ' : 'Unlink note ') + name(path) + (ambiguous(path, field) ? ' (' + path + ')' : '')}</span><button type="button" className="todo-selection-remove" disabled={saving} aria-labelledby={labelId + field + index} onClick={() => change(current=>({[field]:current[field].filter((item,itemIndex)=>!(itemIndex===index&&item===path))}),true)}><span aria-hidden="true"><Icon name="close" size={14}/></span></button></span>)}
    <button className="todo-property-action todo-detail-add" type="button" aria-haspopup="dialog" disabled={saving} onClick={event => {
     pickSelection({
      title: field === 'lists' ? 'Find a list' : 'Find a note',
      choices: (field === 'lists' ? snapshot.lists.filter(list => !list.archived) : snapshot.notes).filter(item => !edit[field].includes(item.path)),
      listIcons: field === 'lists',
      single: true,
      selected: [],
      apply: ([path]) => {
       if (!path) return;
       change(current => current[field].includes(path) ? {} : { [field]: [...current[field], path] }, true);
      },
     }, event.currentTarget);
    }}><Icon name={field === 'lists' ? 'plus' : 'link'} size={15}/>{field === 'lists' ? 'Add list' : 'Link note'}</button>
   </div></div>)}
  </div>
  <StepsField body={edit.body} disabled={saving} change={change} />
  <MarkdownBodyField value={stepsBlock(edit.body)?.description ?? edit.body} path={document.task.path} render={renderMarkdown} disabled={saving} change={description => change(current => ({ body: updateDescription(current.body, description) }))} />
  {document.task.createdAt && <footer className="todo-detail-created">
   Created on <time dateTime={document.task.createdAt}>{createdDate.format(new Date(document.task.createdAt))}</time>
  </footer>}
 </form>;
}
