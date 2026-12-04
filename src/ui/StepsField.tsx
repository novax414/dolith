import { useId, useLayoutEffect, useRef, useState } from 'react';
import { NamedButton } from './NamedButton';
import { Icon } from './Icon';
import { useAutoGrow } from './useAutoGrow';
import type { ComponentProps } from 'react';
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
 const [error, setError] = useState('');
 useLayoutEffect(() => {
  if (editor || !returnFocus.current) return;
  const { selector, quiet } = returnFocus.current;
  const target = section.current?.querySelector<HTMLButtonElement>(selector) ?? section.current?.querySelector<HTMLButtonElement>('.todo-step-add');
  returnFocus.current = undefined;
  if (target && quiet) target.dataset.stepSavedFocus = '';
  target?.focus({ preventScroll: true });
 }, [editor]);
 if (!block) return <p className="todo-muted">Edit the Steps block in Markdown.</p>;

 const steps = block.steps;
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
 function remove(index: number): void {
  const after = updateSteps(body, entries => entries.filter((_, i) => i !== index));
  change(current => current.body === body ? { body: after } : {}, true);
  const selector = steps.length > 1 ? '[data-step-name="' + Math.min(index, steps.length - 2) + '"]' : '.todo-step-add';
  const win = section.current?.ownerDocument.defaultView;
  win?.requestAnimationFrame(() => {
   if (section.current?.ownerDocument.activeElement === section.current?.ownerDocument.body) {
    section.current?.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
   }
  });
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
   <span id={headingId} className="todo-property-label">Steps{steps.length > 0 && ' · ' + steps.filter(step => step.done).length + '/' + steps.length}</span>
   <button type="button" className="todo-property-action todo-detail-add todo-step-add" disabled={disabled}
    onClick={() => setEditor({ text: '' })}><Icon name="plus" size={15}/>Add step</button>
  </div>
  {steps.map((step, index) => <div className="todo-step" data-complete={step.done} key={index}>
   <label className="todo-step-check" data-disabled={disabled || undefined}>
    <span className="todo-visually-hidden">{step.text}</span>
    <input className="todo-visually-hidden" type="checkbox" checked={step.done} disabled={disabled} onChange={event => {
     const done = event.target.checked;
     mutate(entries => replace(entries, index, step, { ...step, done }));
    }} />
    <span className="todo-step-box" aria-hidden="true"><Icon name="check" size={13}/></span>
   </label>
   {editor?.original?.index === index ? field() :
    <button type="button" className="todo-step-name" data-step-name={index} disabled={disabled}
     onBlur={event => { delete event.currentTarget.dataset.stepSavedFocus; }}
     onClick={() => setEditor({ original: { index, step }, text: step.text })}>{step.text}</button>}
   <NamedButton type="button" className="todo-icon-button todo-step-remove" label={'Remove step ' + step.text} disabled={disabled}
    onClick={() => remove(index)}><Icon name="close" size={14}/></NamedButton>
  </div>)}
  {editor && (!editor.original || !steps[editor.original.index]) && <div className="todo-step todo-step-new" onBlur={event => {
   if (!discarding.current && !event.currentTarget.contains(event.relatedTarget)) save(false);
  }}>
   <label className="todo-step-check" data-disabled="true">
    <span className="todo-visually-hidden">Complete new step</span>
    <input className="todo-visually-hidden" type="checkbox" checked={false} disabled />
    <span className="todo-step-box" aria-hidden="true" />
   </label>
   {field()}
   {!!editor.text.trim() && <NamedButton type="button" className="todo-icon-button todo-step-remove" label="Discard new step" disabled={disabled}
    onPointerDown={event => { if (event.button === 0) discarding.current = true; }}
    onTouchStart={() => { discarding.current = true; }}
    onPointerCancel={() => { discarding.current = false; }}
    onTouchCancel={() => { discarding.current = false; }}
    onClick={() => closeEditor(true)}><Icon name="close" size={14}/></NamedButton>}
  </div>}
  {error && <p className="todo-step-error" role="alert">{error}</p>}
 </section>;
}
