import assert from 'node:assert/strict';
import { listReorderChecks } from './list-reorder-checks.mjs';
import { join } from 'node:path';
import { boardDragChecks, listTaskTouchChecks } from './task-drag-checks.mjs';
import { mobileKeyboardChecks } from './mobile-keyboard-checks.mjs';

export async function consistencyChecks(page, artifactDir, {width, theme, name, touch}) {
 const heading = page.locator('.todo-header h1');
 const screenshot = key => page.screenshot({ path: join(artifactDir, name + '-' + key + '.png') });
 const go = async (scope, title) => {
  await page.evaluate(route=>window.uiReview.navigate(route),scope);
  await page.getByRole('heading',{name:title,level:1,exact:true}).waitFor();
  const bounds = await heading.evaluate(el=>({width:el.clientWidth,required:el.scrollWidth}));
  assert.ok(bounds.width >= bounds.required - 1, title + ' is clipped: ' + JSON.stringify(bounds));
 };
 const fit = async selector => {
  const clipped = await page.locator(selector).evaluateAll(elements => elements.filter(el => {
   const r=el.getBoundingClientRect();
   return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
  }).map(el=>el.innerText || el.getAttribute('aria-label') || el.className));
  assert.deepEqual(clipped, [], selector + ' exceeds the visible panel');
 };
 const square = async icon => {
  const metrics = await icon.evaluate(button=>{
   const r=button.getBoundingClientRect(), svg=button.querySelector('svg');
   const glyph=svg.getBoundingClientRect();
   return {width:r.width,height:r.height,dx:glyph.x+glyph.width/2-r.x-r.width/2,dy:glyph.y+glyph.height/2-r.y-r.height/2};
  });
  assert.equal(metrics.width, touch ? 44 : 36, JSON.stringify(metrics));
  assert.equal(metrics.height, metrics.width, JSON.stringify(metrics));
  assert.ok(Math.abs(metrics.dx)<0.5 && Math.abs(metrics.dy)<0.5, JSON.stringify(metrics));
 };
 await page.getByRole('heading',{name:'All tasks',exact:true,level:1}).waitFor();
 await page.evaluate(()=>{
  window.uiReview.patchTask('one',{due:'2026-11-12',createdAt:'2026-11-01T10:00:00.000Z'});
  window.uiReview.patchTask('two',{due:'2026-11-13',status:'in-progress',
   repeatRule:{cadence:'weekly',interval:1,anchor:'2026-11-13',weekdays:[5]}});
 });
 await go('upcoming','Upcoming');
 await fit('.todo-header button');
 const plus=page.getByRole('button',{name:'Add task on 2026-11-12',exact:true});
 await plus.waitFor();
 await square(plus);
 if (!touch) {
  const color = await plus.evaluate(el=>getComputedStyle(el).backgroundColor);
  await plus.hover();
  assert.notEqual(await plus.evaluate(el=>getComputedStyle(el).backgroundColor),color);
 }
 await screenshot('upcoming');
 await plus.press('Enter');
 const form=page.getByRole('form',{name:'New task'});
 await form.waitFor();
 await square(form.getByRole('button',{name:'Cancel new task',exact:true}));
 await form.getByRole('button',{name:/Due date.*12 Nov/}).waitFor();
 const pickerBounds = async (dialog, {top = 0, height = page.viewportSize().height, gap = 18} = {}) => {
  const box = await dialog.boundingBox();
  assert.ok(box.y >= top + gap - 1 && box.y + box.height <= top + height - gap + 1, JSON.stringify(box));
  assert.ok(box.x >= 11 && box.x + box.width <= width - 11, JSON.stringify(box));
  const search = await dialog.getByRole('searchbox').boundingBox();
  const apply = await dialog.getByRole('button',{name:'Apply',exact:true}).boundingBox();
  assert.ok(search.height >= 40 && search.y >= box.y && apply.height >= 44 && apply.y + apply.height <= box.y + box.height);
  return box.height;
 };
 await form.getByRole('button',{name:'Choose notes',exact:true}).click();
 const notes=page.getByRole('dialog',{name:'Choose notes'});
 await notes.getByRole('searchbox').waitFor();
 const notesHeight = touch ? await pickerBounds(notes) : 0;
 if (touch) await screenshot('choose-notes');
 const close = dialog => dialog.getByRole('button',{name:/^Close(?: dialog)?$/});
 const verifyClose = async dialog => {
  await close(dialog).waitFor();
  assert.equal(await close(dialog).count(),1);
  assert.equal(await dialog.getByRole('button',{name:'Cancel',exact:true}).count(),0);
 };
 await verifyClose(notes);
 const ideas=notes.getByRole('checkbox',{name:'Ideas',exact:true});
 await ideas.check();
 await close(notes).click();
 await notes.waitFor({state:'hidden'});
 await form.getByRole('button',{name:'Choose notes',exact:true}).click();
 await ideas.waitFor();
 assert.equal(await ideas.isChecked(),false);
 await ideas.check();
 await notes.getByRole('button',{name:'Apply',exact:true}).click();
 await notes.waitFor({state:'hidden'});
 await form.getByRole('button',{name:'Set repeat',exact:true}).click();
 const repeat=page.getByRole('dialog',{name:'Repeat',exact:true});
 await verifyClose(repeat);
 await repeat.getByRole('button',{name:'Custom…',exact:true}).click();
 if (touch) await page.evaluate(()=>document.body.setCssProps({'--safe-area-inset-bottom':'34px'}));
 await repeat.getByRole('spinbutton').fill('3');
 const repeatGap = await repeat.evaluate(dialog=>{
  const footer = dialog.querySelector('.todo-repeat-actions');
  const button = footer.querySelector('button.mod-cta');
  const bounds = dialog.getBoundingClientRect();
  return bounds.bottom - button.getBoundingClientRect().bottom;
 });
 assert.ok(repeatGap >= 0 && repeatGap <= (touch ? 16 : 24), 'Repeat footer gap: '+repeatGap);
 if (touch) await page.evaluate(()=>document.body.style.removeProperty('--safe-area-inset-bottom'));
 await verifyClose(repeat);
 await close(repeat).click();
 await repeat.waitFor({state:'hidden'});
 await form.getByRole('button',{name:'Set repeat',exact:true}).click();
 await repeat.getByRole('button',{name:/^Weekly/}).click();
 await repeat.waitFor({state:'hidden'});
 if (touch) await page.evaluate(()=>window.uiReview.visibleViewport(innerHeight));
 await form.getByRole('button',{name:'Choose lists',exact:true}).click();
 const lists=page.getByRole('dialog',{name:'Choose lists'});
 await verifyClose(lists);
 const school=lists.getByRole('checkbox',{name:'School',exact:true});
 await school.check();
 await close(lists).click();
 await lists.waitFor({state:'hidden'});
 await form.getByRole('button',{name:'Choose lists',exact:true}).click();
 await school.waitFor();
 assert.equal(await school.isChecked(),false);
 if (touch) {
  const search = lists.getByRole('searchbox');
  await search.waitFor();
  const listHeight = await pickerBounds(lists);
  assert.ok(listHeight <= 600 && listHeight > notesHeight);
  await screenshot('choose-lists');
  await search.tap();
  await page.evaluate(()=>window.uiReview.visibleViewport(260,12));
  await pickerBounds(lists,{top:12,height:260,gap:8});
  const results = lists.locator('.todo-picker-options');
  assert.ok(await results.evaluate(el=>el.clientHeight >= 44 && el.scrollHeight > el.clientHeight));
  await results.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  assert.ok(await results.evaluate(el=>el.scrollTop>0));
  await search.fill('Personal');
  assert.equal(await lists.getByRole('checkbox').count(),1);
 }
 await lists.getByRole('checkbox',{name:'Personal',exact:true}).check();
 await lists.getByRole('button',{name:'Apply',exact:true}).click();
 await lists.waitFor({state:'hidden'});
 if (touch) await page.evaluate(()=>window.uiReview.resetViewport());
 await form.getByRole('textbox',{name:'Task name'}).fill('Plan the next release');
 const options = form.locator('.todo-quick-options');
 const last = options.getByRole('button', { name: 'Choose notes', exact: true });
 const submit = form.getByRole('button', { name: 'Add', exact: true });
 assert.equal(await options.evaluate(element => getComputedStyle(element).flexWrap), 'nowrap');
 await last.scrollIntoViewIfNeeded();
 const [track, add, note] = await Promise.all([options.boundingBox(), submit.boundingBox(), last.boundingBox()]);
 assert.ok(note.x >= track.x - 1 && note.x + note.width <= track.x + track.width + 1);
 assert.ok(Math.abs(add.y + add.height / 2 - note.y - note.height / 2) < 1);
 assert.ok(add.x >= track.x + track.width - 1 && add.x + add.width <= page.viewportSize().width + 1);
 await screenshot('composer');
 await form.getByRole('button',{name:'Cancel new task',exact:true}).click();

 await page.evaluate(() => window.uiReview.openNavigation());
 const sidebarList = page.locator('#fixture-native-navigation .todo-navigation-list-row button').nth(1);
 await sidebarList.press('Shift+F10');
 assert.equal(await page.getByRole('menuitem', { name: 'Move up', exact: true }).getAttribute('data-icon'), 'arrow-up');
 assert.equal(await page.getByRole('menuitem', { name: 'Move down', exact: true }).getAttribute('data-icon'), 'arrow-down');
 await page.keyboard.press('Escape');
 await listReorderChecks(page, touch);
 await page.evaluate(() => window.uiReview.closeNavigation());

 await go('search','Search');
 const hint = page.getByText('Search task names, lists and descriptions', { exact: true });
 const centered = await hint.evaluate(element => {
  const bounds = element.getBoundingClientRect();
  const area = element.closest('.todo-search-results').getBoundingClientRect();
  return Math.abs(bounds.x + bounds.width / 2 - area.x - area.width / 2) < 2 &&
    Math.abs(bounds.y + bounds.height / 2 - area.y - area.height / 2) < 2 && area.height >= innerHeight * 0.5;
 });
 assert.ok(centered, 'Empty search hint is centered in available space');
 await screenshot('search-empty');
 const searchBox = page.getByRole('searchbox', { name: 'Search tasks' });
 await page.evaluate(() => window.uiReview.patchTask('two', { title: 'Markdown in the title', due: '2026-11-20' }));
 await searchBox.fill('markdown');
 const results = page.locator('.todo-search-results .todo-task-title');
 await page.waitForFunction(() => document.querySelector('.todo-search-results .todo-task-title')?.textContent === 'Markdown in the title');
 assert.equal(await results.first().textContent(), 'Markdown in the title');
 assert.ok(await results.count() > 1, 'Also shows description matches');
 await searchBox.clear();
 const statusFilter = page.locator('.todo-view-controls').getByRole('button',{name:/^Status: /});
 if (width <= 420) {
  const checkSearchRow = async () => {
   const [input, filter] = await Promise.all([searchBox.boundingBox(),statusFilter.boundingBox()]);
   assert.ok(Math.abs(input.y-filter.y)<1 && Math.abs(input.height-filter.height)<1);
   assert.ok(input.width>filter.width && input.x+input.width<filter.x && filter.x+filter.width<=width);
   if (touch) assert.ok(filter.height>=44);
   return input.width;
  };
  const defaultWidth=await checkSearchRow();
  await statusFilter.click();
  await page.getByRole('menuitemcheckbox',{name:'In progress',exact:true}).click();
  await page.getByRole('button',{name:'Status: In progress',exact:true}).waitFor();
  assert.equal(await checkSearchRow(),defaultWidth);
 }
 await statusFilter.click();
 await page.getByRole('menuitemcheckbox',{name:'Done',exact:true}).click();
 await page.getByRole('button',{name:'Archived synthetic task',exact:true}).waitFor();
 await fit('.todo-view-controls :is(input,button)');
 await screenshot('search');

 const compact = width <= 480;
 const verifyAddHeader = async name => {
  const header = page.locator('.todo-header');
  const add = header.getByRole('button',{name,exact:true});
  const layout = await header.evaluate(row=>{
   const heading=row.querySelector('h1').getBoundingClientRect();
   const actions=Array.from(row.querySelectorAll('button'),button=>button.getBoundingClientRect()).filter(box=>box.width>0);
   return {height:row.getBoundingClientRect().height,center:heading.y+heading.height/2,actions:actions.map(box=>[box.y+box.height/2,box.width])};
  });
  assert.equal(layout.actions.length,compact?3:4);
  assert.ok(layout.height<=46 && layout.actions.every(([center,width])=>Math.abs(center-layout.center)<1&&width>=(touch?44:36)),JSON.stringify(layout));
  await square(add);
  assert.equal(await add.locator('svg').count(),1);
  return add;
 };
 await go('recurring','Recurring');
 await fit('.todo-header button');
 {
  const recurringAdd = await verifyAddHeader('New recurring task');
  await screenshot('recurring-header');
  await recurringAdd.click();
  await form.getByRole('button',{name:'Repeat: Daily',exact:true}).waitFor();
  await form.getByRole('button',{name:'Cancel new task',exact:true}).click();
  await form.waitFor({state:'hidden'});
 }
 await go('all','All tasks');
 await fit('.todo-header button');
 const display=page.getByRole('button',{name:compact?'Task view options':'Display options',exact:true});
 const openLayout = async () => {
  await display.click();
  if(compact) await page.getByRole('menuitem',{name:/^View · /}).click();
 };
 await verifyAddHeader('Add task');
 if(compact){
  await screenshot('compact-header');
  await openLayout();
  const previewOption=page.getByRole('menuitemcheckbox',{name:'Show description preview',exact:true});
  assert.equal(await previewOption.getAttribute('aria-checked'),'false');
  await previewOption.click();
  const excerpt=page.getByRole('button',{name:'Go for a walk',exact:true}).locator('.todo-task-description-preview');
  await excerpt.getByText('Markdown description',{exact:true}).waitFor();
  assert.equal(await excerpt.locator('strong').count(),1);
  assert.deepEqual(await excerpt.evaluate(el=>({
   whiteSpace:getComputedStyle(el).whiteSpace, overflow:getComputedStyle(el).textOverflow,
  })),{whiteSpace:'nowrap',overflow:'ellipsis'});
  await screenshot('description-preview');
  await openLayout();
  assert.equal(await previewOption.getAttribute('aria-checked'),'true');
  await previewOption.click();
  await excerpt.waitFor({state:'detached'});
  await display.click();
  await page.getByRole('menuitem',{name:'Sort · Due date',exact:true}).click();
  assert.equal(await page.getByRole('menu').locator(':scope > div').first().textContent(), 'Sort by');
  await page.getByRole('menuitemcheckbox',{name:'Title',exact:true}).click();
  await display.click();
  await page.getByRole('menuitem',{name:'Sort · Title',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.uiReview.navigate(window.uiReview.snapshot().lists[0].path));
  await page.locator('.todo-heading-link').first().waitFor();
  await display.click();
  await page.getByRole('menuitem',{name:'List actions…',exact:true}).click();
  await page.getByRole('menuitem',{name:'Edit list',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await go('all','All tasks');
 }
 const layout=async target=>{
  await openLayout();
  assert.equal(await page.getByRole('menu').locator(':scope > div').first().textContent(), 'View layout');
  await page.getByRole('menuitemcheckbox',{name:target,exact:true}).click();
 };
 await layout('Board');
 const column=page.locator('.todo-board-column').first();
 await column.waitFor();
 if (touch) assert.ok((await column.boundingBox()).width>=238,'Board should use the available room for task names');
 await screenshot('board');
 await boardDragChecks(page,touch);

 await layout('Calendar');
 const calendar=page.locator('.todo-planner-grid');
 const day = date => calendar.locator('button[data-date="' + date + '"]');
 const verifyCalendarFrame = async () => {
  const edges = await calendar.evaluate(grid=>{
   const style = getComputedStyle(grid);
   const fields = ['borderStartStartRadius','borderStartEndRadius','borderEndStartRadius','borderEndEndRadius'];
   const cells = [...grid.children];
   return {
    frame: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
    corners: [cells[0],cells[6],cells.at(-7),cells.at(-1)].map((cell,index)=>{
     const name = fields[index];
     return [parseFloat(style[name]), parseFloat(getComputedStyle(cell.querySelector('button'))[name])];
    }),
   };
  });
  assert.deepEqual(edges.frame,['1px','1px','1px','1px']);
  assert.ok(edges.corners.every(([outer,inner])=>outer>1 && inner===outer-1),JSON.stringify(edges));
 };
 const monthbar=page.locator('.todo-planner-monthbar');
 const period=monthbar.locator('.todo-planner-period-label');
 const expand=monthbar.getByRole('button',{name:/^Show month,/});
 const collapse=monthbar.getByRole('button',{name:/^Show week,/});
 await calendar.waitFor();
 assert.equal(await calendar.locator('button[data-date]').count(),7);
 await verifyCalendarFrame();
 const weekDays = calendar.locator('button[data-date]');
 for (const corner of [weekDays.first(), weekDays.last()]) {
  await corner.locator('.todo-planner-day-number').click();
  assert.equal(await corner.getAttribute('aria-pressed'),'true');
 }
 await monthbar.getByRole('button',{name:'Today',exact:true}).click();
 assert.equal(await expand.getAttribute('aria-expanded'),'false');
 assert.equal(await expand.getAttribute('aria-controls'),await calendar.getAttribute('id'));
 await square(monthbar.getByRole('button',{name:'Previous week',exact:true}));
 await square(monthbar.getByRole('button',{name:'Next week',exact:true}));
 await monthbar.getByRole('button',{name:'Previous week',exact:true}).click();
 assert.equal(await day('2026-11-01').getAttribute('aria-pressed'),'true');
 assert.match(await period.textContent(),/Oct.*Nov/);
 await monthbar.getByRole('button',{name:'Next week',exact:true}).click();
 assert.equal(await day('2026-11-08').getAttribute('aria-pressed'),'true');
 await day('2026-11-08').press('ArrowRight');
 const nextDay = day('2026-11-09');
 assert.equal(await nextDay.getAttribute('aria-pressed'),'true');
 await page.waitForFunction(()=>document.activeElement?.dataset.date==='2026-11-09');
 const newDay=day('2026-11-12').locator('.todo-planner-day-number');
 if (touch) await newDay.tap();
 else await newDay.click();
 assert.equal(await day('2026-11-12').getAttribute('aria-pressed'),'true');
 if (touch) await day('2026-11-12').locator('.todo-planner-day-count').waitFor();
 await page.screenshot({path:join(artifactDir,name+'-calendar-week.png'),animations:'disabled'});
 if (touch) await expand.tap();
 else await expand.press('Enter');
 assert.equal(await collapse.getAttribute('aria-expanded'),'true');
 assert.equal(await day('2026-11-12').getAttribute('aria-pressed'),'true');
 assert.equal(await calendar.locator('button[data-date]').count(),42);
 await verifyCalendarFrame();
 await collapse.press('Space');
 assert.equal(await calendar.locator('button[data-date]').count(),7);
 assert.equal(await day('2026-11-12').getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'Add task',exact:true}).click();
 await form.getByRole('button',{name:/Due date.*12 Nov/}).waitFor();
 await form.getByRole('button',{name:'Cancel new task',exact:true}).click();
 await expand.click();
 await square(monthbar.getByRole('button',{name:'Previous month',exact:true}));
 await square(monthbar.getByRole('button',{name:'Next month',exact:true}));
 if (compact) {
  const month=period;
  await monthbar.getByRole('button',{name:'Previous month',exact:true}).click();
  await monthbar.getByRole('button',{name:'Previous month',exact:true}).click();
  assert.equal(await month.textContent(),'September 2026');
  const geometry=await monthbar.evaluate((bar,minTarget)=>{
   const title=bar.querySelector('.todo-planner-period-label');
   const center=el=>el.getBoundingClientRect().top+el.getBoundingClientRect().height/2;
   const controls=Array.from(bar.querySelectorAll('button')).filter(button=>button.getClientRects().length);
   return {sameLine:controls.every(button=>Math.abs(center(button)-center(title))<1),
    titleFits:title.scrollWidth<=title.clientWidth,
    targetsFit:controls.every(button=>button.clientWidth>=minTarget&&button.clientHeight>=minTarget)};
  },touch?44:36);
  assert.deepEqual(geometry,{sameLine:true,titleFits:true,targetsFit:true});
  await fit('.todo-planner-monthbar button');
  assert.equal(await monthbar.getByRole('button',{name:/^No date/}).count(),0);
  await display.click();
  const noDate=page.getByRole('menuitemcheckbox',{name:/^No date \(\d+\)$/});
  assert.equal(await noDate.getAttribute('aria-checked'),'false');
  await noDate.click();
  const agenda=page.getByRole('heading',{name:'No date',exact:true});
  await agenda.waitFor();
  await display.click();
  assert.equal(await noDate.getAttribute('aria-checked'),'true');
  await noDate.click();
  await agenda.waitFor({state:'hidden'});
  assert.equal(await month.textContent(),'September 2026');
  await monthbar.getByRole('button',{name:'Today',exact:true}).click();
  await page.locator('.todo-planner-day[aria-current=date][aria-pressed=true]').waitFor();
 } else {
  const noDate=monthbar.getByRole('button',{name:/^No date \(\d+\)$/});
  await noDate.click();
  assert.equal(await noDate.getAttribute('aria-pressed'),'true');
  await noDate.click();
  assert.equal(await noDate.getAttribute('aria-pressed'),'false');
 }
 await screenshot('calendar');
 await layout('List');
 await layout('Calendar');
 await collapse.waitFor();
 assert.equal(await calendar.locator('button[data-date]').count(),42);
 await layout('List');
 if (touch) await listTaskTouchChecks(page);
 if (compact) await square(display);
 await page.evaluate(()=>window.uiReview.openNewList());
 const newList=page.getByRole('dialog',{name:'New list',exact:true});
 const listName = newList.getByRole('textbox',{name:'List name',exact:true});
 const create = newList.getByRole('button',{name:'Create',exact:true});
 assert.ok(await create.isDisabled());
 await listName.fill('   ');
 assert.ok(await create.isDisabled());
 await listName.fill('Website launch');
 assert.ok(await create.isEnabled());
 await newList.getByRole('button',{name:'Orange',exact:true}).click();
 await newList.getByRole('button',{name:'folder',exact:true}).click();
 assert.equal(await newList.locator('.todo-list-title [data-icon=folder][data-color=orange]').count(),1);
 await fit('.todo-appearance button');
 await screenshot('list-appearance');
 await newList.getByRole('button',{name:'Cancel',exact:true}).click();

 const task=page.getByRole('button',{name:'Plan a quiet weekend',exact:true}).first();
 await task.press('Shift+F10');
 await page.getByRole('menuitem',{name:'Choose lists…',exact:true}).click();
 await lists.waitFor();
 assert.equal(await lists.getByRole('checkbox',{name:'Personal',exact:true}).isChecked(),true);
 assert.equal(await lists.locator('[data-color=red][data-icon=heart]').count(),1);
 await lists.getByRole('checkbox',{name:'School',exact:true}).check();
 await page.evaluate(()=>window.uiReview.holdSave());
 await lists.getByRole('button',{name:'Apply',exact:true}).click();
 await lists.getByRole('button',{name:'Saving…',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await lists.count(),1);
 await page.evaluate(()=>{window.uiReview.externalChange();window.uiReview.releaseSave();});
 await lists.getByRole('alert').getByText(/Could not save/).waitFor();
 assert.ok(await lists.getByRole('checkbox',{name:'School',exact:true}).isChecked());
 await close(lists).click();

 const editingRow = page.locator('[data-task-id="one"] .todo-task-content');
 await editingRow.click();
 const editingDetail = page.getByRole('form',{name:'Task details'});
 const editingTitle = editingDetail.getByRole('textbox',{name:'Task name'});
 const creationDate = editingDetail.locator('.todo-detail-created');
 await creationDate.waitFor();
 const footerStyle = await creationDate.evaluate(el=>{
  const style = getComputedStyle(el);
  return {align:style.textAlign, gap:parseFloat(style.marginBlockStart), sticky:style.position==='sticky'};
 });
 assert.equal(footerStyle.align,'center');
 if (!footerStyle.sticky) assert.ok(footerStyle.gap >= 40);
 const discardEdits = editingDetail.getByRole('button',{name:'Discard unsaved edits…',exact:true});
 await editingDetail.getByRole('button',{name:'Task actions',exact:true}).click();
 const taskActions = page.getByRole('menu');
 await taskActions.getByRole('menuitem',{name:'Open as Markdown',exact:true}).waitFor();
 assert.equal(await taskActions.getByText(/Reload saved version|Forget local recovery/).count(),0);
 await page.keyboard.press('Escape');
 assert.equal(await discardEdits.count(),0);
 await page.evaluate(()=>window.uiReview.holdSave());
 await editingTitle.fill('Conflicting mobile and desktop edit');
 await page.evaluate(async ()=>{
  window.uiReview.externalChange();
  window.uiReview.releaseSave();
  await window.uiReview.flush();
 });
 await discardEdits.click();
 const discardDialog = page.getByRole('dialog',{name:'Discard unsaved edits?',exact:true});
 await discardDialog.getByRole('button',{name:'Keep editing',exact:true}).click();
 assert.equal(await editingTitle.inputValue(),'Conflicting mobile and desktop edit');
 await discardEdits.click();
 await discardDialog.getByRole('button',{name:'Discard edits',exact:true}).click();
 await discardEdits.waitFor({state:'detached'});
 assert.equal(await editingTitle.inputValue(),'Plan a quiet weekend');
 await editingDetail.getByRole('button',{name:'Tasks',exact:true}).click();

 await page.evaluate(() => window.openFixtureQuickAdd(false));
 const capture = page.getByRole('dialog',{name:'Quick add task',exact:true});
 const captureTitle = capture.getByRole('textbox',{name:'Task name',exact:true});
 await captureTitle.fill('Call tomorrow');
 const modalWidth = (await capture.boundingBox()).width;
 assert.ok(modalWidth <= Math.min(width, 620) && modalWidth >= Math.min(width - 32, 440));
 if (width > 1000) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ ...viewport, width: 2560 });
  assert.ok((await capture.boundingBox()).width <= 620);
  await page.setViewportSize(viewport);
 }
 const captureOptions = capture.locator('.todo-quick-options');
 const captureAdd = capture.getByRole('button',{name:'Add',exact:true});
 const [captureTrack, captureSubmit] = await Promise.all([captureOptions.boundingBox(), captureAdd.boundingBox()]);
 assert.ok(Math.abs(captureSubmit.y + captureSubmit.height / 2 - captureTrack.y - captureTrack.height / 2) < 1);
 assert.ok(captureSubmit.x >= captureTrack.x + captureTrack.width - 1);
 assert.equal(await capture.getByRole('button',{name:'Cancel new task',exact:true}).count(),0);
 assert.equal(await capture.getByRole('button',{name:/^Close/}).count(),1);
 assert.equal(await capture.getByRole('button',{name:/^Use /}).count(),0);
 await capture.getByRole('button',{name:'Add',exact:true}).click();
 await capture.waitFor({state:'hidden'});
 assert.ok(await page.evaluate(() => window.uiReview.snapshot().tasks.some(task => task.title === 'Call tomorrow' && !task.due)));
 await page.evaluate(() => window.openFixtureQuickAdd());
 await captureTitle.fill('Zitra koupit Žluté auto');
 await capture.getByRole('button',{name:'Set repeat',exact:true}).click();
 await repeat.getByRole('button',{name:'Daily',exact:true}).click();
 await capture.getByRole('button',{name:/^Use Zitra · /}).click();
 assert.equal(await captureTitle.inputValue(),'koupit Žluté auto');
 await capture.getByRole('button',{name:'Repeat: Daily',exact:true}).waitFor();
 await capture.getByRole('button',{name:'Add',exact:true}).click();
 await capture.waitFor({state:'hidden'});
 assert.ok(await page.evaluate(() => window.uiReview.snapshot().tasks.some(task =>
  task.title === 'koupit Žluté auto' && task.due === '2026-11-09' && task.repeatRule?.cadence === 'daily' &&
  task.repeatRule.anchor === task.due)));
 await page.evaluate(() => window.openFixtureQuickAdd());
 await captureTitle.fill('Send report tomorrow');
 await capture.getByRole('button',{name:/^Use /}).waitFor();
 await captureTitle.press('Escape');
 await capture.waitFor({state:'hidden'});
 assert.ok(await page.evaluate(() => !window.uiReview.snapshot().tasks.some(task => task.title.includes('Send report'))));
 await page.evaluate(() => {
  window.enableFixtureFilenameSync();
  window.uiReview.replaceTasks([]);
  window.uiReview.navigate('all');
 });
 await page.getByText('No tasks yet', { exact: true }).waitFor();
 await page.evaluate(() => window.openFixtureQuickAdd());
 await captureTitle.fill('First task');
 await capture.getByRole('button',{name:'Add',exact:true}).click();
 const first = page.getByRole('button', { name: 'First task', exact: true });
 await first.click();
 const detailTitle = page.getByRole('form', { name:'Task details' }).getByRole('textbox',{name:'Task name'});
 await detailTitle.fill('Updated title');
 await detailTitle.press('Enter');
 await page.waitForFunction(() => window.uiReview.snapshot().tasks.some(task => task.path === 'ToDo/Tasks/Updated title.md'));
 assert.equal(await detailTitle.inputValue(),'Updated title');

 if (touch) await mobileKeyboardChecks(page);

 await page.evaluate(()=>window.uiReview.replaceTasks(Array.from({length:5000},(_,i)=>({
  id:'bulk-'+i,path:'Bulk '+i+'.md',title:'Bulk task '+String(i).padStart(4,'0'),lists:[],related:[],
  status:i<200?'open':'done',
 }))));
 await go('done','Done');
 const pages = page.getByRole('navigation',{name:'Task pages',exact:true});
 const bottomPages = page.getByRole('navigation',{name:'Task pages at end',exact:true});
 const tasksPerPage = page.locator('.todo-list-pane article.todo-task');
 const range = value => pages.getByText(value,{exact:true}).waitFor();
 await range('1–100 of 4,800');
 assert.equal(await tasksPerPage.count(),100);
 assert.ok(await pages.getByRole('button',{name:'Previous page'}).isDisabled());
 for (const pager of [pages,bottomPages]) {
  const geometry = await pager.evaluate(nav => {
   const center = el => {
    const box = el.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
   };
   const [previous,summary,next] = [...nav.children].map(center);
   return {
    x:summary[0] - center(nav.parentElement)[0],
    y:Math.max(Math.abs(summary[1] - previous[1]),Math.abs(summary[1] - next[1])),
    spacing:(summary[0] - previous[0]) - (next[0] - summary[0]),
   };
  });
  assert.ok(Object.values(geometry).every(delta=>Math.abs(delta)<1),JSON.stringify(geometry));
  await square(pager.getByRole('button',{name:'Previous page'}));
  await square(pager.getByRole('button',{name:'Next page'}));
 }

 await bottomPages.getByRole('button',{name:'Next page'}).click();
 await range('101–200 of 4,800');
 assert.ok(await pages.evaluate(el=>el.ownerDocument.activeElement===el));
 await tasksPerPage.first().locator('.todo-task-content').click();
 await page.getByRole('form',{name:'Task details'}).getByRole('button',{name:'Tasks',exact:true}).click();
 await range('101–200 of 4,800');

 await go('search','Search');
 const status = page.getByRole('button',{name:/^Status:/});
 await status.click();
 await page.getByRole('menuitemcheckbox',{name:'Any status',exact:true}).click();
 const bulkSearch = page.getByRole('searchbox',{name:'Search tasks'});
 await bulkSearch.fill('bulk');
 await range('1–100 of 5,000');
 assert.equal(await tasksPerPage.count(),100);
 await pages.getByRole('button',{name:'Next page'}).click();
 await range('101–200 of 5,000');
 await status.click();
 await page.getByRole('menuitemcheckbox',{name:'To do',exact:true}).click();
 await range('1–100 of 200');
 await pages.getByRole('button',{name:'Next page'}).click();
 await range('101–200 of 200');
 assert.ok(await pages.getByRole('button',{name:'Next page'}).isDisabled());
 await bulkSearch.fill('bulk task 0000');
 await tasksPerPage.getByRole('button',{name:'Bulk task 0000',exact:true}).waitFor();
 assert.equal(await tasksPerPage.count(),1);
 assert.equal(await pages.count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 return {theme, width, plusCentered:true, noClippedActions:true, boardAndCalendar:true, searchStatus:true,
  appearancePreview:true, sharedListPicker:true, conflictKeepsSelection:true, globalQuickAdd:true, boundedTaskPages:true};
}
