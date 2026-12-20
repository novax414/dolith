import { DATE_LOCALE } from './dateLocale';
import { useLayoutEffect, useRef, useState } from 'react';
import { CADENCES, firstOccurrence, readRepeat } from '../domain/recurrence';
import type { Cadence, Occurrence, RepeatRule } from '../domain/recurrence';
import { localDate } from '../domain/task';
import { Icon } from './Icon';
import { OptionMenu } from './OptionMenu';

const labels: Record<Cadence, string> = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const units: Record<Cadence, string> = { daily: 'days', weekdays: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' };
const customUnits = CADENCES.filter(cadence => cadence !== 'weekdays').map(value => ({ value, label: units[value] }));
const weekday = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short' });
const historyFormat = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const weekdayLabel = (day: number): string => weekday.format(new Date(2024, 0, 7 + day, 12));

export function repeatLabel(rule: RepeatRule): string {
 if (rule.afterCompletion) return rule.interval + ' ' + (rule.interval === 1 ? units[rule.cadence].slice(0, -1) : units[rule.cadence]) + ' after completion';
 const frequency = rule.interval === 1 ? labels[rule.cadence] : 'Every ' + rule.interval + ' ' + units[rule.cadence];
 return rule.cadence === 'weekly' && rule.weekdays?.length ? frequency + ' · ' + rule.weekdays.map(weekdayLabel).join(', ') : frequency;
}

type Apply = (rule: RepeatRule | null, due?: string) => void;
export interface RepeatRequest { rule?: RepeatRule; due?: string; apply: Apply }
export type PickRepeat = (request: RepeatRequest, anchor: HTMLElement) => void;

export function RepeatPicker({ rule, due, disabled, apply }: {
 rule?: RepeatRule; due?: string; disabled: boolean; apply: Apply;
}) {
 const seed = due ?? localDate();
 const seedDay = new Date(seed + 'T12:00:00').getDay();
 const isPreset = (value: Cadence) => !rule?.afterCompletion && rule?.cadence === value && rule.interval === 1 &&
  (value !== 'weekly' || rule.weekdays?.length === 1 && rule.weekdays.includes(seedDay));
 const [custom, setCustom] = useState(!!rule && !isPreset(rule.cadence));
 const repeatOptions = useRef<HTMLDivElement>(null);
 const focusAfterSwitch = useRef(false);
 useLayoutEffect(() => {
  if (!focusAfterSwitch.current) return;
  focusAfterSwitch.current = false;
  const target = custom ? '.todo-repeat-interval :is(input, button):enabled' : '.todo-repeat-custom-action';
  repeatOptions.current?.querySelector<HTMLElement>(target)?.focus();
 }, [custom]);
 function switchMode(next: boolean, fromKeyboard: boolean): void {
  setError('');
  focusAfterSwitch.current = fromKeyboard;
  setCustom(next);
 }
 const [cadence, setCadence] = useState(rule && rule.cadence !== 'weekdays' ? rule.cadence : 'weekly');
 const [interval, setInterval] = useState(String(rule?.interval ?? 1));
 const [after, setAfter] = useState(!!rule?.afterCompletion);
 const [weekdays, setWeekdays] = useState<number[]>(rule?.weekdays ?? [seedDay]);
 const [error, setError] = useState('');
 function commit(frequency: Cadence, amount: number, days: number[]): void {
  if (frequency !== 'weekdays' && (!Number.isInteger(amount) || amount < 1 || amount > 365)) {
   setError('Enter a whole number from 1 to 365.');
   return;
  }
  try {
   const anchor = rule?.cadence === frequency && due ? rule.anchor : seed;
   const next = readRepeat({ ...(custom && after && frequency !== 'weekly' && { afterCompletion: true }), cadence: frequency, interval: frequency === 'weekdays' ? 1 : amount, anchor, weekdays: days });
   // A new undated weekly series starts on the next chosen weekday.
   const first = due ?? firstOccurrence(frequency === 'weekly' ? { ...next, interval: 1 } : next, seed);
   apply(!due && frequency === 'weekly' ? { ...next, anchor: first } : next, first);
  } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
 }
 return <div className="todo-repeat-picker" ref={repeatOptions}>
  {!custom ? <div className="todo-repeat-presets">
   {CADENCES.map(value => (
    <button key={value} type="button" disabled={disabled} aria-pressed={isPreset(value)} onClick={() => commit(value, 1, [seedDay])}>
     <span>{labels[value]}</span>{value === 'weekly' && <span className="todo-repeat-hint">{weekdayLabel(seedDay)}</span>}
     {isPreset(value) && <Icon name="check" size={15}/>}
    </button>
   ))}
   <button className="todo-repeat-custom-action" type="button" disabled={disabled} onClick={event => switchMode(true, event.detail === 0)}>
    Custom…<span className="todo-calendar-next"><Icon name="back" size={15}/></span>
   </button>
  </div> : <div className="todo-repeat-custom">
   <div className="todo-repeat-interval">
    <label>Every <input type="number" step="any" aria-valuemin={1} aria-valuemax={365} onKeyDown={event => {
     if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); commit(cadence, Number(interval), weekdays); }
    }} value={interval} disabled={disabled} onChange={event => setInterval(event.target.value)}/></label>
    <OptionMenu name="Repeat unit" value={cadence} disabled={disabled} change={setCadence}
     options={customUnits}/>
   </div>
   {cadence !== 'weekly' && <label className="todo-relative-repeat"><input type="checkbox" checked={after} disabled={disabled}
    onChange={event => setAfter(event.target.checked)}/>Count from completion if late</label>}
    {after && cadence !== 'weekly' && <p className="todo-muted">Update Dolith on all devices first. Older versions cannot open this schedule.</p>}
   {cadence === 'weekly' && <fieldset><legend>Repeat on</legend><div className="todo-repeat-weekdays">{[1, 2, 3, 4, 5, 6, 0].map(day =>
    <button type="button" key={day} disabled={disabled} aria-pressed={weekdays.includes(day)} onClick={() => setWeekdays(previous =>
     previous.includes(day) ? previous.filter(value => value !== day) : [...previous, day])}>{weekdayLabel(day)}</button>)}</div></fieldset>}
  </div>}
  {!!error && <p role="alert">{error}</p>}
  {(custom || rule) && <div className="todo-dialog-actions todo-repeat-actions">
   {custom ? <>
    <button type="button" className="todo-repeat-back" onClick={event => switchMode(false, event.detail === 0)}><Icon name="back" size={15}/>Back</button>
    <button type="button" className="mod-cta" disabled={disabled} onClick={() => commit(cadence, Number(interval), weekdays)}>Apply</button>
   </> : <button type="button" className="todo-repeat-remove" disabled={disabled} onClick={() => apply(null, due)}>Remove repeat</button>}
  </div>}
 </div>;
}

export function RepeatField({ rule, due, history, disabled, apply, pickRepeat }: {
 rule?: RepeatRule; due?: string; history: readonly Occurrence[]; disabled: boolean; apply: Apply; pickRepeat: PickRepeat;
}) {
 return <section className="todo-repeat-field">
  <div className="todo-property-row">
   <span className="todo-property-label">Repeat</span>
   <button className="todo-property-action" type="button" disabled={disabled} aria-haspopup="dialog"
    onClick={event => pickRepeat({ rule, due, apply }, event.currentTarget)}><Icon name="repeat" size={15}/>{rule ? repeatLabel(rule) : 'Set repeat'}</button>
  </div>
  {!!history.length && <details className="todo-occurrence-history"><summary>History ({history.length})</summary>
   <ol>{[...history].reverse().map(entry => <li key={entry.plannedFor + '/' + entry.completedAt}>
    <time dateTime={entry.plannedFor}>{entry.plannedFor}</time>
    {' · Completed '}{historyFormat.format(new Date(entry.completedAt))}
   </li>)}</ol>
  </details>}
 </section>;
}
