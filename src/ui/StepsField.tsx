import { useId, useLayoutEffect, useRef, useState } from 'react';
import { beginPointerDrag } from './showTaskDragPreview';
import { Menu, Platform } from 'obsidian';
import { showMenu } from './showMenu';
import { NamedButton } from './NamedButton';
import { Icon } from './Icon';
import { useAutoGrow } from './useAutoGrow';
import type { ComponentProps, PointerEvent } from 'react';
import { updateSteps, stepsBlock } from '../domain/steps';
import type { Step } from '../domain/steps';
import type { EditIntent } from '../application/DetailEditor';

type StepEdit = { text: string; original?: { index: number; step: Step } };

function StepInput({ value, ...props }: ComponentProps<'textarea'> & { value: string }) {
 const input = useRef<HTMLTextAreaElement>(null);
 useAutoGrow(input, value);
 useLayoutEffect(() => {
  const field = input.current;
  if (field) field.setSelectionRange(field.value.length, field.value.length);
 }, []);
 return <textarea {...props} ref={input} rows={1} className="todo-step-editor" value={value} />;
}

export function StepsField({ body, disabled, change }: { body: string; disabled: boolean; change: (intent: EditIntent, immediate?: boolean) => void }) {
 const block = stepsBlock(body);
 const headingId = useId();
 const editorLabel = useId();
 const section = useRef<HTMLElement>(null);
 const returnFocus = useRef<{ selector: string; quiet: boolean }>(undefined);
 const discarding = useRef(false);
 const [editor, setEditor] = useState<StepEdit>();
 const [hideCompleted, setHideCompleted] = useState(false);
 const [removed, setRemoved] = useState<{ before: Step[]; after: Step[] }>();
 const drag = useRef<() => void>(undefined);
 useLayoutEffect(() => () => { drag.current?.(); drag.current = undefined; }, [body, disabled, hideCompleted, editor]);
 const stepMenu = useRef<Menu>(undefined);
 useLayoutEffect(() => () => { stepMenu.current?.hide(); }, []);
 const [error, setError] = useState('');
 useLayoutEffect(() => {
  if (editor || !returnFocus.current) return;
  const { selector, quiet } = returnFocus.current;
  const target = section.current?.querySelector<HTMLElement>(selector) ?? section.current?.querySelector<HTMLElement>('.todo-step-add');
  returnFocus.current = undefined;
  if (target && quiet) target.dataset.stepSavedFocus = '';
  target?.focus({ preventScroll: true });
 }, [editor, body]);
 if (!block) return <p className="todo-muted">Edit the Steps block in Markdown.</p>;
 if (block.fenced) return <p className="todo-muted">Close the code fence in the description to edit steps.</p>;

 const steps = block.steps;
 const completed = steps.filter(step => step.done).length;
 const visible = steps.flatMap((step, index) => hideCompleted && step.done ? [] : [index]);
 function mutate(update: (entries: Step[]) => Step[]): boolean {
  try {
   change(current => ({ body: updateSteps(current.body, update) }), true);
   setError('');
   return true;
  } catch (reason) {
   setError(reason instanceof Error ? reason.message : String(reason));
   return false;
  }
 }
 function replace(entries: Step[], index: number, expected: Step, value: Step): Step[] {
  if (entries[index]?.text !== expected.text || entries[index]?.done !== expected.done) {
   throw new Error('This step changed while you were editing it. Cancel, then reopen the step.');
  }
  return entries.map((entry, i) => i === index ? value : entry);
 }
 function closeEditor(restoreFocus: boolean, quiet = false): void {
  discarding.current = false;
  if (restoreFocus) {
   returnFocus.current = {
    selector: editor?.original ? '[data-step-name="' + editor.original.index + '"]' : '.todo-step-add',
    quiet,
   };
  }
  setEditor(undefined);
  setError('');
 }
 function save(enter: boolean): void {
  if (!editor) return;
  const title = editor.text.trim();
  const { original } = editor;
  if (!title || original?.step.text === title) { closeEditor(enter, !!original); return; }
  if (!mutate(entries => original ? replace(entries, original.index, original.step, { ...original.step, text: title }) :
   [...entries, { text: title, done: false }])) return;
  if (enter && !original) setEditor({ text: '' });
  else closeEditor(enter, true);
 }
 function same(a: Step[], b: Step[]) {
  return a.length === b.length && a.every((step, i) => step.text === b[i]?.text && step.done === b[i]?.done);
 }
 function moveStep(index: number, target: number) {
  if (index === target) return;
  if (mutate(entries => {
   if (!same(entries, steps)) throw Error('Steps changed. Try moving the step again.');
   // Reorder only visible slots, preserving completed steps hidden between them.
   const ordered = visible.map(i => entries[i]!);
   ordered.splice(visible.indexOf(target), 0, ...ordered.splice(visible.indexOf(index), 1));
   visible.forEach((slot, i) => { entries[slot] = ordered[i]!; });
   return entries;
  })) {
   setRemoved(undefined);
   returnFocus.current = { selector: '[data-step-name="' + target + '"]', quiet: false };
  }
 }
 function startDrag(event: PointerEvent<HTMLDivElement>, index: number) {
  if (disabled || editor || visible.length < 2) return;
  const source = event.currentTarget;
  if (event.pointerType === 'touch' && !source.querySelector('.todo-step-grip')?.contains(event.target as Node)) return;
  drag.current?.();
  let marked: HTMLElement | undefined;
  const clear = () => { if (marked) delete marked.dataset.stepDrop; marked = undefined; };
  const target = (element: Element | null) => {
   const row = element?.closest<HTMLElement>('[data-step-slot]');
   return row && row !== source && row.parentElement === section.current ? row : undefined;
  };
  drag.current = beginPointerDrag(event.nativeEvent, source, {
   hover: element => {
    clear();
    marked = target(element);
    if (marked) marked.dataset.stepDrop = Number(marked.dataset.stepSlot) < index ? 'before' : 'after';
   },
   drop: element => {
    clear();
    const row = target(element);
    if (row) moveStep(index, Number(row.dataset.stepSlot));
   },
   cancel: clear,
  });
 }
 function stepActions(event: MouseEvent, index: number, position: number): void {
  stepMenu.current?.hide();
  const menu = new Menu();
  stepMenu.current = menu;
  menu.onHide(() => { if (stepMenu.current === menu) stepMenu.current = undefined; });
  if (!Platform.isMobile) menu.setUseNativeMenu(false);
  function apply(target?: number): void {
   if (!section.current) return;
   if (target !== undefined) { moveStep(index, target); return; }
   const after = steps.filter((_, i) => i !== index);
   const changed = mutate(entries => {
    // A native menu can remain open while the task is updated in another pane.
    if (!same(entries, steps)) throw Error('The steps changed. Open the step menu again.');
    return after;
   });
   if (!changed) return;
   setRemoved({ before: steps, after });
   const next = visible[position + 1];
   const focus = target ?? (next === undefined ? visible[position - 1] : next - 1);
   returnFocus.current = { selector: focus === undefined ? '.todo-step-add' : '[data-step-name="' + focus + '"]', quiet: false };
  }
  const up = visible[position - 1], down = visible[position + 1];
  if (up !== undefined) menu.addItem(item => item.setTitle('Move up').setIcon('arrow-up').onClick(() => apply(up)));
  if (down !== undefined) menu.addItem(item => item.setTitle('Move down').setIcon('arrow-down').onClick(() => apply(down)));
  if (visible.length > 1) menu.addSeparator();
  menu.addItem(item => item.setTitle('Remove step').setIcon('trash-2').setWarning(true).onClick(() => apply()));
  showMenu(menu, event);
 }
 function field() {
  return <>
   <span id={editorLabel} className="todo-visually-hidden">{editor?.original ? 'Edit step' : 'Step name'}</span>
   <StepInput aria-labelledby={editorLabel} placeholder="Step name" autoFocus value={editor?.text ?? ''}
    disabled={disabled} onFocus={() => { discarding.current = false; }} onBlur={editor?.original && steps[editor.original.index] ? () => save(false) : undefined} onChange={event => {
     const text = event.target.value.replace(/[\r\n]+/g, ' ');
     setEditor(previous => previous && { ...previous, text });
    }} onKeyDown={event => {
     if (event.nativeEvent.isComposing) return;
     if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeEditor(true); }
     if (event.key === 'Enter') { event.preventDefault(); save(true); }
    }}/>
  </>;
 }
 return <section className="todo-steps" aria-labelledby={headingId} ref={section}>
  <div className="todo-property-row todo-steps-heading">
   <span id={headingId} className="todo-property-label">Steps</span>
   <button type="button" className="todo-property-action todo-detail-add todo-step-add" disabled={disabled}
    onClick={() => setEditor({ text: '' })}><Icon name="plus" size={15}/>Add step</button>
  </div>
  {visible.map((index, position) => {
   const step = steps[index]!;
   return <div className="todo-step" data-complete={step.done} key={index} data-step-slot={index}
    onPointerDown={event => startDrag(event, index)}
    onContextMenu={event => {
     if (!disabled && !(event.target as Element).closest('textarea,input')) {
      event.preventDefault(); event.stopPropagation();
      stepActions(event.nativeEvent, index, position);
     }
    }}>
   <label className="todo-step-check" data-disabled={disabled}>
    <span className="todo-visually-hidden">{step.text}</span>
    <input className="todo-visually-hidden" type="checkbox" checked={step.done} disabled={disabled} onChange={event => {
     const done = event.target.checked;
     if (mutate(entries => replace(entries, index, step, { ...step, done })) && done && hideCompleted) {
      const next = visible[position + 1] ?? visible[position - 1];
      returnFocus.current = { selector: next === undefined ? '.todo-step-toggle' : '[data-step-check="' + next + '"]', quiet: false };
     }
    }} data-step-check={index} />
    <span className="todo-step-box" aria-hidden="true"><Icon name="check" size={13}/></span>
   </label>
   {editor?.original?.index === index ? field() :
    <button type="button" className="todo-step-name" data-step-name={index} disabled={disabled}
     onKeyDown={event => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
       event.preventDefault(); event.stopPropagation();
       event.currentTarget.dispatchEvent(new event.currentTarget.ownerDocument.defaultView!.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      }
     }}
     onBlur={event => { delete event.currentTarget.dataset.stepSavedFocus; }}
     onClick={() => setEditor({ original: { index, step }, text: step.text })}>{step.text}</button>}
   <NamedButton type="button" className="todo-icon-button todo-step-grip" label={'Step actions: ' + step.text} disabled={disabled}
    aria-haspopup="menu" onClick={event => stepActions(event.nativeEvent, index, position)}><Icon name="grip" size={16}/></NamedButton>
  </div>;
  })}
  {editor && (!editor.original || !steps[editor.original.index]) && <div className="todo-step todo-step-new" onBlur={event => {
   if (!discarding.current && !event.currentTarget.contains(event.relatedTarget)) save(false);
  }}>
   <label className="todo-step-check" data-disabled="true">
    <span className="todo-visually-hidden">Complete new step</span>
    <input className="todo-visually-hidden" type="checkbox" checked={false} disabled />
    <span className="todo-step-box" aria-hidden="true" />
   </label>
   {field()}
   {!!editor.text.trim() && <NamedButton type="button" className="todo-icon-button todo-step-remove todo-glyph-close-button" label="Discard new step" disabled={disabled}
    onPointerDown={event => { if (event.button === 0) discarding.current = true; }}
    onTouchStart={() => { discarding.current = true; }}
    onPointerCancel={() => { discarding.current = false; }}
    onTouchCancel={() => { discarding.current = false; }}
    onClick={() => closeEditor(true)}><Icon name="close" size={14}/></NamedButton>}
  </div>}
  {completed > 0 && <button type="button" className="todo-quiet-button todo-step-toggle"
   aria-expanded={!hideCompleted} onClick={() => setHideCompleted(value => !value)}>
   {hideCompleted ? 'Show completed (' + completed + ')' : 'Hide completed'}
  </button>}
  {removed && same(steps, removed.after) && <button type="button" className="todo-quiet-button todo-step-toggle" disabled={disabled}
   onClick={() => {
    if (mutate(entries => {
     if (!same(entries, removed.after)) throw Error('Steps changed. Cannot undo removal.');
     return removed.before;
    })) setRemoved(undefined);
   }}>Undo step removal</button>}
  {error && <p className="todo-step-error" role="alert">{error}</p>}
 </section>;
}
