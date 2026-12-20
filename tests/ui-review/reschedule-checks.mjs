import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function rescheduleChecks(page, artifactDir, compact) {
 await page.getByRole('heading',{name:'All tasks',exact:true,level:1}).waitFor();
 await page.evaluate(() => {
  const planned = [
   {id:'landing',title:'Publish the landing page',due:'2026-11-07'},
   {id:'weekly',title:'Review weekly metrics',due:'2026-11-08',status:'in-progress',
    repeatRule:{cadence:'weekly',anchor:'2026-11-02',weekdays:[1],interval:1},
    occurrences:[{plannedFor:'2026-11-09',nextDue:'2026-11-08',completedAt:'2026-11-02T12:00:00.000Z'}]},
   {id:'check',title:'Check the welcome email',due:'2026-11-09'},
   {id:'send',title:'Send the rollout checklist',due:'2026-11-09'},
   {id:'closed',title:'Already done',due:'2026-11-09',status:'done'},
  ];
  window.uiReview.replaceTasks(planned.map(task => ({status:'open',path:task.id+'.md',lists:[],related:[],...task})));
  window.uiReview.navigate('today');
 });
 const trigger = page.getByRole('button',{name:compact?'Task view options':'Reschedule tasks',exact:true});
 const openReschedule=async()=>{
  await trigger.click();
  if(compact) await page.getByRole('menuitem',{name:'Reschedule tasks',exact:true}).click();
 };
 const mode = page.getByRole('region',{name:'Reschedule tasks',exact:true});
 const receipt = page.locator('.todo-undo-toast');
 const moveTo = mode.getByRole('button',{name:'Move to…',exact:true});
 const group = name => mode.getByRole('region',{name,exact:true});
 const check = title => mode.getByRole('checkbox',{name:'Select '+title,exact:true});
 const select = name => page.getByRole('menuitem',{name,exact:true}).click();
 const layout = async value => {
  await page.getByRole('button',{name:compact?'Task view options':'Display options',exact:true}).click();
  if(compact) await page.getByRole('menuitem',{name:/^View · /}).click();
  await page.getByRole('menuitemcheckbox',{name:value,exact:true}).click();
 };
 await page.getByRole('heading',{name:'Today',exact:true,level:1}).waitFor();
 if (compact) {
  const header = page.locator('.todo-header');
  const actions = await header.locator('button').evaluateAll(buttons => buttons.map(button=>button.getBoundingClientRect().right));
  assert.ok(actions.every(right=>right <= 320), 'Today header buttons must fit in the viewport');
 }
 await openReschedule();
 await mode.waitFor();
 assert.ok(await moveTo.isDisabled());
 assert.equal(await mode.getByRole('checkbox').count(), 4);
 assert.ok(await mode.evaluate(element=>element===document.activeElement));
 assert.ok(await mode.getByRole('button',{name:'Clear selection',exact:true}).isDisabled());
 await group('Overdue').getByRole('button',{name:'Select overdue',exact:true}).click();
 assert.ok(await check('Publish the landing page').isChecked());
 assert.ok(await check('Review weekly metrics').isChecked());
 assert.ok(!await check('Check the welcome email').isChecked());
 assert.equal(await mode.getByText('Only the current occurrence moves.',{exact:true}).count(),0);
 await group('Overdue').getByText('In progress',{exact:true}).waitFor();
 await mode.getByRole('button',{name:'Clear selection',exact:true}).click();
 assert.ok(!await check('Publish the landing page').isChecked());
 await mode.getByRole('button',{name:'Select all',exact:true}).click();
 await mode.getByText('4 selected',{exact:true}).waitFor();
 await mode.getByRole('button',{name:'Clear selection',exact:true}).click();
 assert.ok(await moveTo.isDisabled());
 await group('Overdue').getByRole('button',{name:'Select overdue',exact:true}).click();
 if (compact) {
  const width = await page.evaluate(()=>document.documentElement.scrollWidth);
  assert.equal(width,320);
  const cancel = mode.getByRole('button',{name:'More task actions',exact:true});
  const selectAll = mode.getByRole('button',{name:'Select all',exact:true});
  const [primary, secondary, selectBox] = await Promise.all([moveTo.boundingBox(), cancel.boundingBox(), selectAll.boundingBox()]);
  assert.ok(primary.height >= 44 && primary.height === secondary.height && primary.y === secondary.y);
  assert.ok(primary.width > secondary.width && secondary.x + secondary.width < primary.x && primary.x + primary.width <= width);
  assert.ok(selectBox.y + selectBox.height < primary.y);
  const closeBox = await mode.getByRole('button',{name:'Close selection',exact:true}).boundingBox();
  const statusBox = await mode.getByText('2 selected',{exact:true}).boundingBox();
  assert.ok(closeBox.y <= statusBox.y && closeBox.y + closeBox.height >= statusBox.y + statusBox.height);
  const clearBox = await mode.getByRole('button',{name:'Clear selection',exact:true}).boundingBox();
  assert.ok(closeBox.width >= 44 && closeBox.height >= 44 && selectBox.height >= 44 && clearBox.height >= 44);
  assert.ok(statusBox.x + statusBox.width <= selectBox.x && selectBox.x + selectBox.width <= clearBox.x && clearBox.x + clearBox.width <= closeBox.x,
   'Count, Select all, Clear and Close stay in visual and keyboard order');
  assert.ok(Math.abs(closeBox.y - selectBox.y) < 1 && Math.abs(closeBox.y - clearBox.y) < 1, 'Selection controls share a row');
  const selectControl = mode.getByRole('button',{name:'Select all',exact:true});
  const clearControl = mode.getByRole('button',{name:'Clear selection',exact:true});
  const closeControl = mode.getByRole('button',{name:'Close selection',exact:true});
  await selectControl.focus(); await page.keyboard.press('Tab');
  assert.ok(await clearControl.evaluate(el=>document.activeElement===el));
  await page.keyboard.press('Tab');
  assert.ok(await closeControl.evaluate(el=>document.activeElement===el));
  assert.equal(await group('Overdue').getByRole('button',{name:'Clear overdue',exact:true}).evaluate(el=>el.lastChild.textContent),'Clear');
 }
 await page.mouse.move(0,0);
 await page.screenshot({path:join(artifactDir,compact?'reschedule-mobile.png':'reschedule-desktop.png'),fullPage:true});
 await moveTo.click();
 await select('Today');
 await mode.getByRole('alert').getByText(/A completed occurrence already exists/).waitFor();
 await receipt.getByText(/1 task moved to/).waitFor();
 if (compact) {
  const [toast, actions] = await Promise.all([receipt.boundingBox(), mode.locator('.todo-reschedule-actions').boundingBox()]);
  assert.ok(toast.y + toast.height <= actions.y || actions.y + actions.height <= toast.y);
 }
 assert.ok(await check('Review weekly metrics').isChecked());
 assert.ok(!await check('Publish the landing page').isChecked());
 await receipt.getByRole('button',{name:'Undo',exact:true}).click();
 await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='landing').due==='2026-11-07');
 await mode.getByRole('button',{name:'Close selection',exact:true}).click();
 assert.ok(await trigger.evaluate(element=>element===document.activeElement));

 await openReschedule();
 await check('Check the welcome email').check();
 await moveTo.click();
 await select('Today');
 await mode.waitFor({state:'detached'});
 await page.getByText('Task is already scheduled for that date.',{exact:true}).waitFor();
 assert.equal(await receipt.count(),0);

 await openReschedule();
 await check('Check the welcome email').check();
 await moveTo.click();
 await select('Remove due date');
 await mode.waitFor({state:'detached'});
 await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='check').due===undefined);
 await receipt.getByRole('button',{name:'Undo',exact:true}).click();
 await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='check').due==='2026-11-09');

 await layout('Board');
 await openReschedule();
 await mode.getByRole('button',{name:'Close selection',exact:true}).click();
 await page.locator('.todo-board').waitFor();
 await layout('Calendar');
 await openReschedule();
 await check('Review weekly metrics').check();
 await moveTo.click();
 await select('Pick a date...');
 const picker = page.getByRole('dialog',{name:'Choose date',exact:true});
 await picker.locator('[data-date="2026-11-12"]').click();
 await mode.waitFor({state:'detached'});
 await page.locator('.todo-planner-grid').waitFor();
 const recurring = await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='weekly'));
 assert.equal(recurring.due,'2026-11-12');
 assert.equal(recurring.repeatRule.anchor,'2026-11-02');
 assert.equal(recurring.occurrences.length,1);

 await page.evaluate(()=>window.uiReview.navigate('all'));
 await layout('Calendar');
 if(!compact) {
  await page.getByRole('button',{name:'Calendar view: Month',exact:true}).click();
  await page.getByRole('menuitemcheckbox',{name:'Week',exact:true}).click();
  const weeklyChip = page.locator('.todo-planner-task').filter({hasText:'Check the welcome email'});
  await weeklyChip.dragTo(page.locator('button[data-date="2026-11-13"]').locator('..'));
  await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='check').due==='2026-11-13');
  await receipt.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='check').due==='2026-11-09');
  await page.getByRole('button',{name:'Calendar view: Week',exact:true}).click();
  await page.getByRole('menuitemcheckbox',{name:'Month',exact:true}).click();
  const chip = page.locator('.todo-planner-task').filter({hasText:'Publish the landing page'});
  await chip.dragTo(page.locator('button[data-date="2026-11-11"]').locator('..'));
  await receipt.getByText(/1 task moved to 11 Nov/).waitFor();
  await receipt.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='landing').due==='2026-11-07');
  await chip.focus();
  await chip.press('Shift+F10');
  await select('Due tomorrow');
  await receipt.getByText(/1 task moved to 10 Nov/).waitFor();
  await page.evaluate(()=>window.uiReview.patchTask('landing',{due:'2026-11-13'}));
  await receipt.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByRole('alert').getByText(/Could not restore the date/).waitFor();
  assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='landing').due),'2026-11-13');
 }
 if (compact) {
  await page.evaluate(()=>{
   window.uiReview.replaceTasks(Array.from({length:36},(_,i)=>({
    id:'scroll-'+i,path:'scroll-'+i+'.md',title:'Sample task '+(i+1),due:'2026-11-09',lists:[],related:[],status:'open',
   })));
   window.uiReview.navigate('today');
   document.body.setCssProps({'--navbar-height':'64px'});
  });
  await openReschedule();
  const scrollport = page.locator('.fixture-host .obsidian-todo-view');
  const visible = async () => {
   const box = await moveTo.boundingBox();
   assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height - 64, JSON.stringify(box));
   return box;
  };
  const first = await visible();
  await scrollport.evaluate(el=>{el.scrollTop=900;});
  assert.ok(Math.abs((await visible()).y-first.y)<1, 'Move to stays reachable while scrolling');
  await scrollport.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const last = check('Sample task 36');
  await last.check();
  assert.ok(await last.isChecked());
  await visible();
  await mode.getByRole('button',{name:'Close selection',exact:true}).click();
 }
 return {groupSelection:true, keyboardFocus:true, partialMove:true, undo:true, noOp:true, layoutsRestored:true, recurrencePreserved:true,
  ...(compact ? { compactFit:true, stickyMobileActions:true } : { calendarDrag:true, keyboardMenu:true, staleUndoProtected:true })};
}
