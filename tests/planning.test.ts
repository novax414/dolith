import { embedSmartList, generatedBlockRange, hasEquivalentSmartEmbed, noteTaskDefaults, noteTaskScope, resolveEmbeddedSmartScope, taskListBlock, taskListKind } from '../src/domain/noteTaskBlock.ts';

void it('keeps copied embedded filters out of the saved Smart List route namespace', () => {
 const source = 'name: Work\nstatus: in-progress';
 const saved = 'smart:' + source;
 const embedded = noteTaskScope(taskListKind(source)!, 'Project.md', 'Project', undefined)!;
 assert.notEqual(embedded, saved);
 assert.equal(embedded.startsWith('smart:'), false);
 assert.equal(resolveEmbeddedSmartScope(embedded, []).scope, saved);
 assert.equal(resolveEmbeddedSmartScope(saved, []).scope, saved);
 assert.deepEqual(resolveEmbeddedSmartScope(embedded, []).filter, resolveEmbeddedSmartScope(saved, []).filter);
});

void it('new embedded Smart Lists resolve a unique stable List after rename, never a reused path', () => {
 const source = 'name: Work\nlist: Old.md\ndue: today';
 const lists = [{ id: 'list-1', title: 'Work', path: 'Old.md' }];
 const stable = embedSmartList(source, lists)!;
 assert.equal(stable, source + '\nlistid: list-1');
 const renamed = [{ ...lists[0]!, path: 'New.md' }, { id: 'list-2', title: 'Replacement', path: 'Old.md' }];
 const scope = noteTaskScope(taskListKind(stable)!, 'Project.md', 'Project', undefined)!;
 const resolved = resolveEmbeddedSmartScope(scope, renamed);
 assert.equal(resolved.filter?.list, 'New.md');
 assert.equal(resolved.missing, false);
 assert.equal(resolveEmbeddedSmartScope(scope, [renamed[1]!]).missing, true);
 assert.equal(resolveEmbeddedSmartScope(scope, [...renamed, { ...renamed[0]!, path: 'Copy.md' }]).missing, true);
 assert.equal(resolveEmbeddedSmartScope('smart:' + source, renamed).filter?.list, 'Old.md');
 assert.equal(embedSmartList(source, []), undefined);
 assert.equal(taskListKind(stable + '\nlistid: duplicate'), undefined);
});

void it('semantic dedupe compares stable ID and copied rules, not old List path or rule order', () => {
 const reference = 'name: Work\nlist: New.md\ndue: today\nlistid: list-1';
 const prior = 'listid: list-1\ndue: today\nname: Work\nlist: Old.md';
 const block = taskListBlock({ source: prior });
 const markdown = ('---\ntitle: Note\n---\n\n' + block + '\n').replaceAll('\n', '\r\n');
 assert.equal(hasEquivalentSmartEmbed(markdown, reference), true);
 assert.equal(hasEquivalentSmartEmbed(markdown, reference.replace('due: today', 'due: future')), false);
 assert.equal(hasEquivalentSmartEmbed(markdown, reference.replace('list-1', 'list-2')), false);
 assert.equal(hasEquivalentSmartEmbed('~~~markdown\n' + block + '\n~~~\n', reference), false);
 assert.equal(hasEquivalentSmartEmbed('---\n' + block + '\n---\n', reference), false);
 assert.equal(hasEquivalentSmartEmbed(taskListBlock({ source: reference.split('\n').slice(0, -1).join('\n') }), reference), false);
});
import { parseEnglishPhrase, suggestEnglishDate } from '../src/domain/englishCapture.ts';
import { suggestCaptureDate } from '../src/domain/captureDate.ts';
import { boardGroups, planningTasks } from '../src/domain/planningViews.ts';
import { parseCzechPhrase, suggestCzechDate } from '../src/domain/czechCapture.ts';
import { stepsBlock, updateDescription, updateSteps } from '../src/domain/steps.ts';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { firstOccurrence, nextOccurrence, readRepeat } from '../src/domain/recurrence.ts';
import { orderTasks, indexSearch } from '../src/domain/taskSearch.ts';
import { DAY_SCOPE, NOTE_SCOPE, readTask, selectTasks } from '../src/domain/task.ts';
import { dailyNoteDate, embeddedTasksBase, isMarkdownBody, plainCheckbox } from '../src/domain/noteTaskContext.ts';
import { readViewPreferences, taskViewPreference } from '../src/ui/viewPreferences.ts';
import { parse } from 'yaml';
import { taskSchedule } from '../src/domain/taskSchedule.ts';
import { relativeReminderInstant, reminderLocalValue } from '../src/domain/reminderTime.ts';
import { activeReminders, matchesReminder, reminderKey } from '../src/domain/reminderQueue.ts';
import { inlineMarkdownSource } from '../src/ui/inlineMarkdown.ts';
import type { Snapshot, Task } from '../src/domain/task.ts';

void it('preserves the 31st and leap-year anchor, while only returning future occurrences', () => {
 const monthly = readRepeat({ cadence: 'monthly', interval: 1, anchor: '2026-01-31' });
 assert.equal(nextOccurrence(monthly, '2026-01-31', '2026-01-31'), '2026-02-28');
 assert.equal(nextOccurrence(monthly, '2026-02-28', '2026-02-28'), '2026-03-31');
 const yearly = readRepeat({ cadence: 'yearly', interval: 1, anchor: '2024-02-29' });
 assert.equal(nextOccurrence(yearly, '2024-02-29', '2027-02-28'), '2028-02-29');
});

void it('handles a weekday, DST boundary, and a biweekly multi-day rule', () => {
 const weekdays = readRepeat({ cadence: 'weekdays', interval: 1, anchor: '2026-03-27' });
 assert.equal(nextOccurrence(weekdays, '2026-03-27', '2026-03-27'), '2026-03-30');
 const weekly = readRepeat({ cadence: 'weekly', interval: 2, weekdays: [1, 5], anchor: '2026-11-02' });
 assert.equal(nextOccurrence(weekly, '2026-11-02', '2026-11-02'), '2026-11-06');
 assert.equal(nextOccurrence(weekly, '2026-11-02', '2026-11-14'), '2026-11-16');
 assert.equal(firstOccurrence(weekly, '2026-11-04'), '2026-11-06');
 assert.throws(() => readRepeat({ cadence:'weekly', interval:1, weekdays:[], anchor:'2026-11-02' }));
});

void it('prepares an inline Markdown excerpt with formatting and inert media labels', () => {
 assert.equal(inlineMarkdownSource('~~~javascript\nalert(1)\n~~~\n\n## **Plan** [[Note|docs]]\n\nNext paragraph'),
  '## **Plan** [[Note|docs]]');
 assert.equal(inlineMarkdownSource('![diagram](https://example.com/file.png) ![[Note|preview]]'),
  '[diagram](https://example.com/file.png) [[Note|preview]]');
 assert.equal(inlineMarkdownSource('A <img src="image.png"> and <https://example.com>'), 'A  and <https://example.com>');
 assert.equal(inlineMarkdownSource('~~~\nunterminated'), '');
 assert.equal(inlineMarkdownSource('<!-- Private comment -->\n\n%% Hidden %%\n\n# Heading'), '# Heading');
});

void it('prioritizes complete title matches over details even when sorted by due date', () => {
 const body: Task = { id: 'body', path: 'Body.md', title: 'Earlier task', due: '2026-11-01', status: 'open', lists: [], related: [] };
 const title: Task = { ...body, id: 'title', path: 'Title.md', title: 'Áhoj světe', due: '2026-11-10' };
 const otherTitle: Task = { ...title, id: 'other', path: 'Other.md', title: 'Ahoj všem kolem', due: '2026-11-09' };
 const search = indexSearch({ tasks: [body, title, otherTitle], lists: [], notes: [], issues: [],
  searchBodies: new Map([[body.path, 'Ahoj světe'], [otherTitle.path, 'světe']]) });
 assert.deepEqual(search('  AHOJ ', 'date'), [otherTitle, title, body]);
 assert.deepEqual(search('ahoj', 'date', 'desc'), [title, otherTitle, body]);
 assert.deepEqual(search('ahoj svete', 'date'), [title, body, otherTitle]);
 assert.deepEqual(search('missing'), []);
});

void it('finds a task once across title, List and Markdown, with or without Czech diacritics', () => {
 const one: Task = {id:'one',path:'A.md',title:'Příprava',status:'open',lists:['Work.md'],related:[]};
 const two: Task = {id:'two',path:'B.md',title:'Rozbor',status:'done',lists:[],related:[],important:true,due:'2026-11-20'};
 const snapshot: Snapshot = { tasks:[one,two], lists:[{path:'Work.md',title:'Přednášky'}], notes:[], issues:[],
  searchBodies:new Map([['A.md','projekční technika']]) };
 assert.deepEqual(indexSearch(snapshot)('prednasky pripravA technika'), [one]);
 assert.deepEqual(indexSearch(snapshot)('rozbor'), [two]);
 assert.deepEqual(orderTasks(snapshot.tasks, 'important'), [two,one]);
 assert.deepEqual(orderTasks(snapshot.tasks, 'title'), [one,two]);
 assert.deepEqual(orderTasks(snapshot.tasks, 'title', 'desc'), [two,one]);
 assert.deepEqual(orderTasks(snapshot.tasks, 'important', 'desc'), [one,two]);
 const earlier = { ...one, due: '2026-10-01' };
 const later = { ...two, due: '2026-11-01' };
 assert.deepEqual(orderTasks([earlier, one, later], 'date', 'asc'), [earlier, later, one]);
 assert.deepEqual(orderTasks([earlier, one, later], 'date', 'desc'), [later, earlier, one]);
 assert.deepEqual(snapshot.tasks, [one,two]);
});

void it('keeps Calendar completions at their scheduled date and Board cards unique per scope', () => {
 const open: Task = { id:'1', title:'Open', path:'One.md', status:'open', due:'2026-11-21', lists:['A.md','B.md'], related:[] };
 const done: Task = { ...open, id:'2', title:'Done', path:'Done.md', status:'done' };
 const tasks = [open, done];
 const progress: Task = {...open, id:'3', path:'Progress.md', status:'in-progress'};
 assert.deepEqual(planningTasks([progress], 'upcoming', undefined, '2026-11-18', false), [progress]);
 assert.deepEqual(boardGroups([progress])[1]?.tasks, [progress]);
 assert.deepEqual(planningTasks(tasks, 'A.md', 'A.md', '2026-11-18', true), [open, done]);
 assert.deepEqual(planningTasks(tasks, 'A.md', 'A.md', '2026-11-18', false), [open]);
 assert.deepEqual(boardGroups(tasks).map(group => [group.title, group.tasks.length]), [['To do',1],['In progress',0],['Done',1]]);
 assert.equal(planningTasks(tasks, 'all', undefined, '2026-11-18', true)[1]?.due, '2026-11-21');
});
void it('proposes Czech dates without modifying unrecognized or impossible phrases', () => {
 assert.deepEqual(suggestCzechDate('Zavolat zítra', '2026-11-18'), {title:'Zavolat',phrase:'zítra',due:'2026-11-19'});
 assert.equal(suggestCzechDate('Poslat v pátek', '2026-11-18')?.due, '2026-11-20');
 assert.equal(suggestCzechDate('Připomenout 29. 2.', '2026-11-18')?.due, '2028-02-29');
 assert.equal(suggestCzechDate('Úklid každé pondělí', '2026-11-18')?.rule?.anchor, '2026-11-23');
 assert.equal(suggestCzechDate('Dokončit 30. 2. 2026', '2026-11-18'), undefined);
 assert.equal(suggestCzechDate('Přečíst příští pátek', '2026-11-18')?.due, '2026-11-27');
});
void it('only changes the managed Steps block, preserving unrelated checklists and CRLF', () => {
 const body = 'Description.\r\n\r\n- [ ] Outside checklist\r\n';
 const withSteps = updateSteps(body, () => [{ text:'One step', done:false }]);
 assert.ok(withSteps.startsWith(body));
 const completed = updateSteps(withSteps, steps => steps.map(step => ({...step,done:true})));
 assert.ok(completed.startsWith(body));
 assert.deepEqual(stepsBlock(completed)?.steps, [{text:'One step',done:true}]);
 assert.ok(updateDescription(completed, 'Edited description\r\n').includes('- [x] One step'));
 assert.throws(() => updateSteps(completed + 'Text after markers', () => []));
 assert.throws(() => updateSteps('~~~md\nInside a fence\n', () => []));
});

void it('keeps literal markers in step text and closed Markdown examples', () => {
 const marker = '<!-- obsidian-todo:steps -->';
 const end = '<!-- /obsidian-todo:steps -->';
 const description = 'Example:\r\n~~~md\r\n' + marker + '\r\n- [ ] Example only\r\n' + end + '\r\n~~~\r\n';
 const steps = [{ text: 'Quote ' + marker + ' and ' + end, done: false }];
 const body = updateSteps(description, () => steps);
 assert.equal(stepsBlock(body)?.description, description);
 assert.deepEqual(stepsBlock(body)?.steps, steps);
 assert.deepEqual(stepsBlock(description)?.steps, []);
});

void it('keeps existing steps separated while a description code fence is being typed', () => {
 const steps = [{ text: 'Persistent step', done: true }];
 const original = updateSteps('Overview', () => steps);
 const unfinished = updateDescription(original, 'Overview\n~~~js\nconst draft = true;');
 const updated = updateDescription(unfinished, 'Overview\n~~~js\nconst draft = false;\n~~~');
 assert.deepEqual(stepsBlock(unfinished)?.steps, steps);
 assert.deepEqual(stepsBlock(updated)?.steps, steps);
 assert.match(stepsBlock(updated)?.description ?? '', /draft = false/);
});

void it('keeps the Steps separator out of the editable description through repeated deletions', () => {
 for (const newline of ['\n', '\r\n']) {
  const marker = ['<!-- obsidian-todo:steps -->', '- [x] Keep me', '<!-- /obsidian-todo:steps -->', ''].join(newline);
  const legacyBody = 'Description' + newline + newline + marker;
  let body = legacyBody;
  assert.equal(stepsBlock(body)?.description, 'Description' + newline);
  for (const text of ['Description' + newline.repeat(3), 'Description' + newline.repeat(2), 'Description' + newline, 'Description', 'Descriptio', '']) {
   body = updateDescription(body, text);
   assert.equal(stepsBlock(body)?.description, text);
   assert.equal(stepsBlock(body)?.block, marker);
  }
  assert.equal(updateSteps(legacyBody, steps => steps), legacyBody);
 }
});

void it('reads trustworthy sort dates and keeps unknown legacy dates at the end in either direction', () => {
 const task = { type: 'todo-task', id: '1', status: 'done', title: 'Older' };
 const older = readTask('A.md', { ...task, completedAt: '2026-11-16', createdAt: '2026-10-16T18:00:00+01:00' });
 const newer = readTask('B.md', { ...task, id: '2', title: 'Newer', completedAt: '2026-11-20T17:00:00Z', createdAt: '2026-11-01T18:00:00+01:00' });
 const legacy = readTask('C.md', { ...task, id: '3', title: 'Legacy', completedAt: '2026-02-30', createdAt: 'file mtime' });
 assert.equal(older.createdAt, '2026-10-16T17:00:00.000Z');
 assert.equal(older.completedAt, '2026-11-16');
 assert.equal(legacy.completedAt, undefined);
 assert.equal(legacy.createdAt, undefined);
 for (const field of ['created', 'completed'] as const) {
  assert.deepEqual(orderTasks([legacy, newer, older], field), [older, newer, legacy]);
  assert.deepEqual(orderTasks([legacy, older, newer], field, 'desc'), [newer, older, legacy]);
 }
});

void it('keeps calendar grids and week boundaries aligned for Monday and Sunday starts', async () => {
 const { monthDays, weekdayColumn, weekDays, shiftCalendarDay } = await import('../src/domain/calendarWeek.ts');
 const first = new Date(2026, 0, 1, 12);
 const monday = monthDays(first, 1);
 const sunday = monthDays(first, 0);
 assert.equal(monday.length, 42);
 assert.equal(sunday.length, 42);
 assert.deepEqual(monday.slice(0, 5).map(date => date.getDate()), [29, 30, 31, 1, 2]);
 assert.deepEqual(sunday.slice(0, 5).map(date => date.getDate()), [28, 29, 30, 31, 1]);
 assert.equal(weekdayColumn(first, 1), 3);
 assert.equal(weekdayColumn(first, 0), 4);
 assert.deepEqual(weekDays(first, 1).map(date => date.getDate()), [29, 30, 31, 1, 2, 3, 4]);
 assert.deepEqual(weekDays(first, 0).map(date => date.getDate()), [28, 29, 30, 31, 1, 2, 3]);
 const afterDst = shiftCalendarDay(new Date(2026, 2, 27, 12), 7);
 assert.equal(afterDst.getDate(), 3);
 assert.equal(afterDst.getHours(), 12);
});

void it('fits the planner month without changing the six-week date picker', async () => {
 const { monthDays } = await import('../src/domain/calendarWeek.ts');
 const feb = new Date(2027, 1, 1, 12);
 assert.equal(monthDays(feb, 1, true).length, 28);
 assert.equal(monthDays(feb, 0, true).length, 35);
 assert.equal(monthDays(new Date(2026, 10, 1, 12), 1, true).length, 42);
 const dec = monthDays(new Date(2026, 11, 1, 12), 1, true);
 assert.equal(dec.length, 35);
 assert.deepEqual(dec.slice(-4).map(day => [day.getMonth(), day.getDate()]), [[11,31],[0,1],[0,2],[0,3]]);
 assert.equal(monthDays(feb, 1).length, 42);
});

void it('restores supported display settings and ignores invalid stored values', () => {
 const base = { layout: 'list', order: 'manual', direction: 'asc', showCompleted: true, manualOrder: ['id:one'] };
 const saved = readViewPreferences({
  'scope:today': { ...base, overdueRange: 30, hideMetadata: true, descriptionPreview: true, calendarPeriod: 'month' },
  'list:one': { ...base, overdueRange: '7', hideMetadata: 'true', descriptionPreview: 1, calendarPeriod: 'year' },
 });
 assert.deepEqual(saved.get('scope:today'), { ...base, overdueRange: 30, hideMetadata: true, descriptionPreview: true, calendarPeriod: 'month' });
 assert.deepEqual(saved.get('list:one'), base);
});

void it('calculates the overdue cut-off across month boundaries and leap day', async () => {
 const { olderOverdueCutoff } = await import('../src/domain/planningViews.ts');
 assert.equal(olderOverdueCutoff('2026-01-01', 7), '2025-12-25');
 assert.equal(olderOverdueCutoff('2028-03-07', 7), '2028-02-29');
});

void it('restores validated per-list preferences and defaults Done to newest completion', () => {
 const today = { layout: 'calendar', order: 'date', direction: 'asc', showCompleted: true };
 const school = { layout: 'board', order: 'created', direction: 'desc', showCompleted: false };
 const settings = readViewPreferences({ 'scope:today': today, 'list:one': school, 'list:bad': { ...school, order: 'bad' }, junk: today });
 assert.deepEqual([...settings.keys()], ['scope:today', 'list:one']);
 assert.deepEqual(taskViewPreference(settings, 'list:one', 'Renamed School.md'), school);
 assert.deepEqual(taskViewPreference(settings, 'scope:done', 'done'),
  { layout: 'list', order: 'completed', direction: 'desc', showCompleted: true });
});

void it('derives context from explicit links and date-specific notes, not note mentions', () => {
 const task: Task = { id: '1', title: 'Prepare slides', status: 'open', path: 'One.md', lists: ['Classes.md'], related: ['Topic.md'], due: '2026-11-18' };
 const related = { ...task, path: 'Two.md', id: '2', related: ['Other/Topic.md'], due: '2026-11-20' };
 assert.deepEqual(selectTasks([task, related], NOTE_SCOPE + 'Topic.md'), [task]);
 assert.deepEqual(selectTasks([task, related], NOTE_SCOPE + 'Classes.md'), [task, related]);
 assert.deepEqual(selectTasks([task, related], DAY_SCOPE + '2026-11-20'), [related]);
 assert.equal(dailyNoteDate(undefined, '2026-11-18'), '2026-11-18');
 assert.equal(dailyNoteDate('2026-11-20', 'Weekly notes'), '2026-11-20');
 assert.equal(dailyNoteDate('2026-02-30', '2026-11-18'), undefined);
 const relatedFilters = parse(embeddedTasksBase('related').split('\n').slice(1, -1).join('\n')) as { filters: { and: unknown[] } };
 assert.deepEqual(relatedFilters.filters.and, ['type == "todo-task"', 'status != "done"', { or: ['lists.contains(this)', 'related.contains(this)'] }]);
 assert.match(embeddedTasksBase('day'), /this\.todoDay.+this\.file\.basename/);
});

void it('recognizes plain unchecked Markdown but leaves managed checkboxes and code alone', () => {
 assert.deepEqual(plainCheckbox('  - [ ] Poslat opravené podklady'), { prefix: '  - ', title: 'Poslat opravené podklady' });
 for (const line of ['- [x] Done', '- [/] In progress', '- [ ] Check 📅 2026-11-18', '- [ ] Check [due:: tomorrow]', '- [ ] Check ^block', '- [ ] Check [[linked note]]', '    - [ ] Indented code']) {
  assert.equal(plainCheckbox(line), undefined);
 }
 assert.equal(isMarkdownBody('---\ntext: |\n'), false);
 assert.equal(isMarkdownBody('---\ntext: hi\n---\n'), true);
 assert.equal(isMarkdownBody('Example\n~~~md\n'), false);
 assert.equal(isMarkdownBody('Example\n~~~md\n~~~\n'), true);
});

void it('parses date and repeat phrases with the English workflow and leaves time as text', () => {
 const today = '2026-11-20';
 const en = (input: string) => suggestEnglishDate(input, today);
 const cs = (input: string) => suggestCzechDate(input, today);
 for (const [input,due] of [
  ['Call tomorrow','2026-11-21'], ['Call the day after tomorrow','2026-11-22'],
  ['Call next Monday','2026-11-23'], ['Call next week','2026-11-23'],
  ['Call in 3 days','2026-11-23'], ['Call January 5','2027-01-05'],
  ['Call 5 January 2027','2027-01-05'], ['Call 2026-12-13','2026-12-13'],
  ['Call 11/23','2026-11-23'], ['Call 23/11','2026-11-23'],
 ]) assert.equal(en(input!)?.due,due,input);
 for (const input of ['Find May', 'Meet 03/04', 'Ship 2026-02-31', 'Call tomorrow at 9', 'Call this Monday', 'every Monday', 'Call every 500 weeks on Monday']) {
  assert.equal(en(input),undefined,input);
 }
 assert.deepEqual(en('Check every 2 weeks on Mon and Thu starting next week')?.rule,
  { cadence:'weekly', interval:2, anchor:'2026-11-23', weekdays:[1,4] });
 assert.equal(en('Review every weekday')?.due,today);
 assert.equal(en('Review every weekend')?.due,'2026-11-21');
 assert.equal(cs('Zavolat za 2 dny')?.due,'2026-11-22');
 assert.equal(cs('Zavolat příští týden')?.due,'2026-11-23');
 assert.equal(cs('Úklid každých 14 dní')?.rule?.interval,14);
 assert.equal(cs('Zavolat zítra v 9:15'),undefined);
 assert.equal(cs('Zavolat zítra v 25:15'),undefined);
});

void it('recognizes Czech and English time expressions without altering the remainder of the title', () => {
 const suggest = (text: string, date = '2026-11-29') => suggestCaptureDate(text, date, parseEnglishPhrase, parseCzechPhrase);
 for (const phrase of ['Zítra', 'zitra', 'ZITRA', 'Zi\u0301tra']) {
  assert.deepEqual(suggest(phrase + ', koupit Žluté auto'), { title:'koupit Žluté auto', phrase, due:'2026-11-30' });
 }
 assert.deepEqual(suggest('Koupit  zitra  Žluté auto'), { title:'Koupit Žluté auto', phrase:'zitra', due:'2026-11-30' });
 assert.deepEqual(suggest('Zítra -5 °C ověřit'), { title:'-5 °C ověřit', phrase:'Zítra', due:'2026-11-30' });
 assert.equal(suggest('vyřešit\u00a0pristi\tpatek')?.due,'2026-12-04');
 assert.equal(suggest('Za 2 dny zkontrolovat')?.due,'2026-12-01');
 assert.equal(suggest('Do patku objednat')?.due,'2026-12-04');
 assert.equal(suggest('Schůzka 5. ledna')?.due,'2027-01-05');
 assert.equal(suggest('29. unora obnovit certifikát')?.due,'2028-02-29');
 assert.equal(suggest('Změřit pristi mesic', '2027-01-31')?.due,'2027-02-28');
 assert.equal(suggest('Zkontrolovat pozitri', '2026-03-28')?.due,'2026-03-30');
 assert.equal(suggest('Tomorrow buy a car')?.title,'buy a car');
 assert.equal(suggest('Send the day after tomorrow notes')?.due,'2026-12-01');
 assert.equal(suggest('Next Monday submit report')?.due,'2026-11-30');
 assert.equal(suggest('January 5, 2027 submit report')?.due,'2027-01-05');
 assert.deepEqual(suggest('Kazde pondeli poslat prehled')?.rule,
  { cadence:'weekly', interval:1, anchor:'2026-11-30', weekdays:[1] });
 assert.deepEqual(suggest('Zálohovat kazdych 14 dni')?.rule,
  { cadence:'daily', interval:14, anchor:'2026-11-29' });
 assert.equal(suggest('Kazdy pracovni den kontrolovat sledování')?.due,'2026-11-30');
 assert.deepEqual(suggest('Every 2 weeks on Monday and Thursday starting next week review')?.rule,
  { cadence:'weekly', interval:2, anchor:'2026-11-30', weekdays:[1,4] });
});

void it('leaves quoted, contradictory, invalid, and time-specific expressions literal', () => {
 const suggest = (text: string, date = '2026-11-29') => suggestCaptureDate(text, date, parseEnglishPhrase, parseCzechPhrase);
 for (const text of [
  'zitraz koupit', 'zitra', 'kazde pondeli', 'Find May', 'Meet 03/04', 'Fix version 3.5', '30. 2. 2026 zkontrolovat',
  'Every 500 weeks on Monday review', 'Every Monday starting 2026-02-31 review', 'Call every 500 weeks on Monday',
  'Call this Monday', 'This Monday call', 'Za 366 dní zavolat',
  'Koupit auto ne zítra', 'Call tomorrow at 9', 'Zítra koupit auto v 9.30', 'Zitra v 9:15 zavolat',
  'Today objednat zítra', 'Dnes objednat zítra', 'Zitra a pozitri objednat',
  'Přečíst „Napíšu zítra dopis“ pozorně', 'Read [[Call tomorrow with agenda]]', 'Open \x60send tomorrow now\x60',
 ]) assert.equal(suggest(text),undefined,text);
 assert.equal(suggest('Zítra koupit', '9999-12-31'),undefined);
 assert.equal(suggest('Zítra koupit', 'invalid'),undefined);
 assert.equal(suggest('Zítra přečíst „At 9“')?.title, 'přečíst „At 9“');
});

void it('only queues open reminders and rejects actions against a changed alert', () => {
 const task: Task = { id: '1', path: 'One.md', title: 'One', status: 'open', lists: [], related: [], reminderAt: '2026-11-21T08:00:00.000Z' };
 const done = { ...task, status: 'done' as const };
 const moved = { ...task, reminderAt: '2026-11-21T09:00:00.000Z' };
 assert.deepEqual(activeReminders([done, moved, task]), [task, moved]);
 assert.equal(matchesReminder(task, task), true);
 assert.equal(matchesReminder(done, task), false);
 assert.equal(matchesReminder(moved, task), false);
 assert.notEqual(reminderKey(moved), reminderKey(task));
});

void it('computes recurring wall times across European daylight-saving changes', () => {
 assert.equal(relativeReminderInstant('2026-03-28',{value:'09:00',zone:'Europe/Prague'},30),'2026-03-28T07:30:00.000Z');
 assert.equal(relativeReminderInstant('2026-03-29',{value:'09:00',zone:'Europe/Prague'},30),'2026-03-29T06:30:00.000Z');
 assert.equal(relativeReminderInstant('2026-03-29',{value:'02:30',zone:'Europe/Prague'},0),'2026-03-29T01:30:00.000Z');
 assert.equal(relativeReminderInstant('2026-10-25',{value:'02:30',zone:'Europe/Prague'},0),'2026-10-25T00:30:00.000Z');
});

void it('recomputes relative reminders after rescheduling and preserves explicit absolute reminders', () => {
 const due='2026-11-20';
 const time={value:'09:00',zone:'Europe/Prague'};
 const relative=taskSchedule({}, {due, taskTime:time, reminderOffset:30});
 assert.equal(relative.reminderAt,'2026-11-20T07:30:00.000Z');
 const next=taskSchedule({...relative, due}, {due:'2026-11-21'});
 assert.equal(next.reminderAt,'2026-11-21T07:30:00.000Z');
 assert.equal(taskSchedule({...relative, due}, {}).reminderAt,undefined);
 const absolute=taskSchedule({...relative, due}, {due, reminderOffset:null, reminderAt:'2026-11-24T07:30:00.000Z'});
 assert.equal(absolute.reminderOffset,undefined);
 assert.equal(taskSchedule({...absolute, due}, {due:'2026-11-21'}).reminderAt,absolute.reminderAt);
 const snoozed=taskSchedule({...relative, due}, {due, reminderAt:'2026-11-20T07:40:00.000Z'});
 assert.equal(snoozed.reminderAt,'2026-11-20T07:40:00.000Z');
 assert.equal(snoozed.reminderOffset,30);
});

void it('reads the native Obsidian Reminder property without losing the canonical time zone', () => {
 const props={type:'todo-task',id:'test',title:'Inspect',status:'open',todoReminderAt:'2026-11-21T08:00:00.000Z',
  todoReminderLocal:'2026-11-21T09:00:00',todoReminderZone:'Europe/Prague'};
 assert.equal(reminderLocalValue(props.todoReminderAt,props.todoReminderZone),props.todoReminderLocal);
 const ready=readTask('Inspect.md',props);
 assert.equal(ready.reminderAt,props.todoReminderAt);
 assert.equal(ready.reminderHandled,undefined);
 const snoozed=readTask('Inspect.md',{...props,todoReminderLocal:'2026-11-21T09:10'});
 assert.equal(snoozed.reminderAt,'2026-11-21T08:10:00.000Z');
 const handled=readTask('Inspect.md',{...props,'todoReminderLocal-done':'2026-11-21T09:00:00'});
 assert.equal(handled.reminderHandled,true);
 assert.equal(handled.status,'open');
 assert.deepEqual(activeReminders([handled]),[]);
});


void it('keeps embedded daily templates relative to the source and limits Base replacement to exact Markdown blocks', () => {
 assert.equal(taskListKind('day\n'),'day');
 assert.equal(taskListKind('day\nextra'),undefined);
 assert.equal(noteTaskScope('day','2026-11-01.md','2026-11-01','2026-11-21'),'day:2026-11-21');
 assert.equal(noteTaskScope('day','Template.md','Template',undefined),undefined);
 assert.deepEqual(noteTaskDefaults('day:2026-11-21',[]),{due:'2026-11-21',lists:[],related:[]});
 assert.deepEqual(noteTaskDefaults('note:Notes/A.md',[]),{lists:[],related:['Notes/A.md']});
 const block=taskListBlock('related');
 const base=embeddedTasksBase('related');
 assert.equal(generatedBlockRange('~~~md\n'+block+'\n~~~',block),undefined);
 assert.equal(generatedBlockRange(base.replace('Status','Custom status'),base),undefined);
 assert.equal(generatedBlockRange('  '+block,block),undefined);
 const wrapped='Heading\r\n\r\n'+base.replaceAll('\n','\r\n')+'\r\n\r\nKeep this.';
 const range=generatedBlockRange(wrapped,base);
 assert.ok(range);
 assert.equal(wrapped.slice(0,range.start)+block+wrapped.slice(range.end),'Heading\r\n\r\n'+block+'\r\n\r\nKeep this.');
});

void it('does not propose a Czech relative date outside the storage calendar', () => {
 assert.equal(suggestCzechDate('Zavolat zítra', '9999-12-31'), undefined);
});

void it('appends newly created undated tasks in date order while preserving legacy rows', () => {
 const task = { id: 'old', path: 'old.md', title: 'Zulu', status: 'open' as const, lists: [], related: [] };
 const first = { ...task, id: 'first', title: 'Bravo', createdAt: '2026-11-26T10:00:00.000Z' };
 const newest = { ...task, id: 'new', title: 'Alpha', createdAt: '2026-11-27T10:00:00.000Z' };
 const scheduled = { ...task, id: 'dated', due: '2026-12-01' };
 assert.deepEqual(orderTasks([newest, task, scheduled, first], 'date').map(item => item.id), ['dated','old','first','new']);
 assert.deepEqual(orderTasks([newest, task, scheduled, first], 'date', 'desc').map(item => item.id), ['dated','old','first','new']);
});
