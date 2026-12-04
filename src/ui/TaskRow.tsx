import { useId } from 'react';
import { STATUS_LABELS } from '../domain/task';
import type { Task, TaskList } from '../domain/task';
import { stepsBlock } from '../domain/steps';
import { InlineMarkdownPreview } from './MarkdownPreview';
import type { RenderMarkdown } from './MarkdownPreview';
import { inlineMarkdownSource } from './inlineMarkdown';
import { Icon } from './Icon';
import { ImportantButton } from './ImportantButton';
import { TaskDueLabel } from './TaskDueLabel';

export function TaskRow({ task, boardCard, body, previewMarkdown, listsByPath, today, disabled, complete, openTask, selected, actions, important, importantValue }: {
    importantValue: boolean;
    actions: (event: MouseEvent) => void; important: () => void;
	task: Task; boardCard: boolean; body?: string; previewMarkdown?: RenderMarkdown; listsByPath: ReadonlyMap<string, TaskList>; today: string; disabled: boolean; selected?: boolean;
	openTask: () => void; complete: (completed: boolean, input: HTMLInputElement) => void;
}) {

    const titleId = useId();
    const metadataId = useId();
    const checkLabelId = useId();
    const metadata = renderTaskMetadata({ task, boardCard, body, listsByPath, today }, metadataId);
    const descriptionId = useId();
    const description = previewMarkdown && body ? inlineMarkdownSource(stepsBlock(body)?.description ?? body) : '';
    const describedBy = [metadata && metadataId, description && descriptionId].filter(Boolean).join(' ');
    return <article data-todo-touch-menu={disabled ? undefined : true} data-task-id={task.id} data-task-path={task.path} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); if (!disabled) actions(event.nativeEvent); }} className={`todo-task ${task.status === 'done' ? 'is-done' : ''} ${selected ? 'is-selected' : ''}`}>
        <label className="todo-check"><span id={checkLabelId} className="todo-visually-hidden">{`${task.status === 'done' ? 'Restore' : 'Complete'} ${task.title}`}</span><input type="checkbox" checked={task.status === 'done'} disabled={disabled}
            aria-labelledby={checkLabelId} onChange={event => complete(event.currentTarget.checked, event.currentTarget)} /><span className="todo-check-mark" aria-hidden="true"><Icon name="check" size={14}/></span></label>
        <button type="button" className="todo-task-content" disabled={disabled} aria-labelledby={titleId} aria-describedby={describedBy || undefined} aria-pressed={selected} onKeyDown={event => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); event.currentTarget.dispatchEvent(new event.currentTarget.ownerDocument.defaultView!.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.bottom })); }
        }} onClick={openTask}>
            <span id={titleId} className="todo-task-title">{task.title}</span>
            {metadata}
            {description && previewMarkdown && <InlineMarkdownPreview id={descriptionId} text={description} path={task.path} render={previewMarkdown}/>}
        </button>

        <ImportantButton value={importantValue} disabled={disabled} label={'Important: ' + task.title} toggle={important} />
    </article>;
}

interface RowMetadata {
 task: Task;
 boardCard?: boolean;
 body?: string;
 listsByPath: ReadonlyMap<string, TaskList>;
 today: string;
}

function renderTaskMetadata({ task, boardCard, body, listsByPath, today }: RowMetadata, id: string) {
 const steps = body ? stepsBlock(body)?.steps : undefined;
 if (!steps?.length && !task.lists.length && !task.due && !task.repeatRule && (boardCard || task.status !== 'in-progress')) return null;
    return <span id={id} className="todo-task-meta">
                {!boardCard && task.status === 'in-progress' && <span className="todo-progress-mark">{STATUS_LABELS[task.status]}</span>}
                {task.repeatRule && <span className="todo-recurring-mark"><Icon name="repeat" size={13}/><span className="todo-visually-hidden">Recurring</span></span>}
                {!!steps?.length && <span>{steps.filter(step => step.done).length}/{steps.length} steps</span>}
                {task.lists.map((path, index) => <span key={path + index}>{listsByPath.get(path)?.title || 'Missing list'}</span>)}
                {task.due && <TaskDueLabel day={task.due} today={today} completed={task.status === 'done'}/>}
    </span>;
}

export function SelectableTaskRow({ checked, disabled, change, ...properties }: RowMetadata & {
 checked: boolean; disabled: boolean; change: (checked: boolean) => void;
}) {
 const label = useId();
 const metadataId = useId();
 const metadata = renderTaskMetadata(properties, metadataId);
 return <label className="todo-task todo-reschedule-row" data-selected={checked} data-disabled={disabled || undefined}>
  <span className="todo-reschedule-check">
   <input type="checkbox" checked={checked} aria-labelledby={label} aria-describedby={metadata ? metadataId : undefined}
    disabled={disabled} onChange={event => change(event.currentTarget.checked)} />
  </span>
  <span className="todo-task-content">
   <span id={label} className="todo-task-title"><span className="todo-visually-hidden">Select </span>{properties.task.title}</span>
   {metadata}
  </span>
 </label>;
}
