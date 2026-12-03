import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function embeddedChecks(page, artifactDir, compact) {
 const width = compact ? 320 : 1440;
 await page.clock.setFixedTime(new Date(2026, 10, 10, 12));
 await page.evaluate(() => window.mountEmbeddedFixtures());
 const project = page.getByRole('region',{name:'Linked tasks'});
 const daily = page.getByRole('region',{name:/Tasks for 9 Nov/});
 const task = project.getByRole('checkbox',{name:'Complete Plan a quiet weekend'});
 await task.waitFor();
 await daily.getByRole('checkbox',{name:'Complete Plan a quiet weekend'}).waitFor();
 const shared = await page.evaluate(() => {
  const main = document.querySelector('.obsidian-todo-view .todo-task');
  const row = document.querySelector('.todo-embedded .todo-task');
  const visuals = [
   ['', ['backgroundColor','borderRadius','borderTopWidth']],
   ['.todo-task-title', ['fontSize','fontWeight','lineHeight']],
   ['.todo-check input', ['borderRadius','borderTopWidth','width','height']],
   ['.todo-important', ['color','minWidth','minHeight']],
  ];
  return visuals.flatMap(([selector, properties]) => {
   const expected = getComputedStyle(selector ? main.querySelector(selector) : main);
   const embedded = getComputedStyle(selector ? row.querySelector(selector) : row);
   return properties.filter(property=>expected[property] !== embedded[property])
    .map(property=>[selector,property,expected[property],embedded[property]]);
  });
 });
 assert.deepEqual(shared,[],'Embedded rows must share the main task surface, title style and circle');
 await project.getByText(/Overdue/).waitFor();
 const star = project.getByRole('button', {name:'Important: Plan a quiet weekend'});
 const dailyStar = daily.getByRole('button', {name:'Important: Plan a quiet weekend'});
 await star.click();
 await dailyStar.and(page.locator('[aria-pressed=true]')).waitFor();
 await dailyStar.click();
 await star.and(page.locator('[aria-pressed=false]')).waitFor();

 const titleButton = project.getByRole('button',{name:'Plan a quiet weekend',exact:true});
 const actions = page.getByRole('dialog', {name:'Actions'});
 await titleButton.click({button:'right'});
 await actions.getByRole('menuitem',{name:'Move to In progress'}).waitFor();
 for (let attempt = 0; attempt < 3; attempt++) {
  await titleButton.dispatchEvent('contextmenu', {button:2, clientX:60, clientY:100, bubbles:true, cancelable:true});
  assert.equal(await actions.count(),1, 'Task menus must replace the previous one');
 }
 assert.equal(await page.locator('.fixture-embedded').getAttribute('data-editor-menus'),'0');
 await actions.getByRole('menuitem',{name:'Move to In progress'}).click();
 await daily.getByText('In progress',{exact:true}).waitFor();
 await titleButton.focus();
 await titleButton.press('Shift+F10');
 await actions.getByRole('menuitem',{name:'Move to To do'}).waitFor();
 await page.keyboard.press('Escape');
 await actions.waitFor({state:'hidden'});
 await titleButton.click({button:'right'});
 await actions.waitFor();
 await page.mouse.click(1,1);
 await actions.waitFor({state:'hidden'});
 await page.locator('.fixture-embedded').dispatchEvent('contextmenu',{button:2,bubbles:true,cancelable:true});
 assert.equal(await page.locator('.fixture-embedded').getAttribute('data-editor-menus'),'1');
 const target = await task.locator('..').boundingBox();
 assert.ok(target.width >= (compact ? 44 : 40));
 if (compact) {
  assert.ok(target.height >= 44);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
 }
 await task.focus();
 await task.press('Space');
 await project.getByText('Task completed',{exact:true}).waitFor();
 await task.waitFor({state:'detached'});
 await daily.getByRole('checkbox',{name:'Complete Plan a quiet weekend'}).waitFor({state:'detached'});
 assert.ok(await project.getByRole('button',{name:'Add task',exact:true}).evaluate(el=>el===el.ownerDocument.activeElement));
 await project.getByRole('button',{name:'Undo',exact:true}).click();
 await task.waitFor();
 await task.press('Space');
 const dismiss=project.getByRole('button',{name:'Dismiss confirmation'});
 await dismiss.waitFor();
 await dismiss.focus();
 await dismiss.press('Enter');
 assert.ok(await project.getByRole('button',{name:'Add task',exact:true}).evaluate(el=>el===el.ownerDocument.activeElement));
 await page.evaluate(()=>window.uiReview.patchTask('one',{status:'open'}));
 await task.waitFor();
 await daily.getByRole('checkbox',{name:'Complete Plan a quiet weekend'}).waitFor();

 await project.getByRole('button',{name:'Add task',exact:true}).click();
 const projectInput = project.getByRole('textbox',{name:'Task name'});
 assert.ok(await projectInput.evaluate(el=>el===el.ownerDocument.activeElement));
 await projectInput.fill('Project from note');
 await project.getByRole('button',{name:'Important new task'}).click();
 await project.getByRole('button',{name:'Choose lists'}).click();
 const lists = page.getByRole('dialog',{name:'Choose lists'});
 await lists.getByText('Personal',{exact:true}).click();
 await lists.getByRole('button',{name:'Apply',exact:true}).click();
 await project.getByRole('button',{name:'Choose notes'}).click();
 const notes = page.getByRole('dialog',{name:'Choose notes'});
 await notes.getByText('Ideas',{exact:true}).click();
 await notes.getByRole('button',{name:'Apply',exact:true}).click();
 await project.getByRole('button',{name:'Set repeat',exact:true}).click();
 await page.getByRole('dialog',{name:'Repeat',exact:true}).getByRole('button',{name:/^Weekly/}).click();
 await projectInput.press('Enter');
 await project.getByRole('button',{name:'Project from note',exact:true}).waitFor();
 const savedProject = await page.evaluate(()=>window.uiReview.snapshot().tasks.find(t=>t.title==='Project from note'));
 assert.deepEqual(savedProject.related, ['Reference.md','Ideas.md']);
 assert.deepEqual(savedProject.lists, ['ToDo/Lists/Personal.md']);
 assert.equal(savedProject.important, true);
 assert.equal(savedProject.due, '2026-11-10');
 assert.equal(savedProject.repeatRule.cadence, 'weekly');
 await daily.getByRole('button',{name:'Add task',exact:true}).click();
 const dailyInput = daily.getByRole('textbox',{name:'Task name'});
 await dailyInput.fill('Dated from note');
 await dailyInput.press('Enter');
 await daily.getByRole('button',{name:'Dated from note',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(t=>t.title==='Dated from note').due),'2026-11-09');

 await daily.getByRole('button',{name:'Add task',exact:true}).click();
 await dailyInput.fill('Outside daily view');
 await daily.getByRole('button',{name:/^Due date/}).click();
 await actions.getByRole('menuitem',{name:/^Today/}).click();
 await daily.getByRole('button',{name:'Add',exact:true}).click();
 await daily.getByText('Task added outside this list').waitFor();
 assert.equal(await daily.getByRole('button',{name:'Outside daily view',exact:true}).count(),0);
 await daily.getByRole('button',{name:'Open task',exact:true}).click();
 const outsideDetail = page.getByRole('form',{name:'Task details'});
 await outsideDetail.waitFor();
 assert.equal(await outsideDetail.getByRole('textbox',{name:'Task name'}).inputValue(),'Outside daily view');
 const outsideLeaf = await outsideDetail.locator('xpath=ancestor::*[starts-with(@id,"native-leaf-")]').getAttribute('id');
 await page.evaluate(id=>window.uiReview.closeNativeLeaf(id),outsideLeaf);

 await project.getByRole('button',{name:'Add task',exact:true}).click();
 await projectInput.fill('Canceled task');
 await projectInput.press('Escape');
 await projectInput.waitFor({state:'detached'});
 assert.ok(await project.getByRole('button',{name:'Add task',exact:true}).evaluate(el=>el===el.ownerDocument.activeElement));
 await project.getByRole('button',{name:'Project from note',exact:true}).click();
 const detail = page.getByRole('form',{name:'Task details'});
 await detail.waitFor();
 assert.equal(await detail.getByRole('textbox',{name:'Task name'}).inputValue(),'Project from note');
 const leafId = await detail.locator('xpath=ancestor::*[starts-with(@id,"native-leaf-")]').getAttribute('id');
 await page.evaluate(id=>window.uiReview.closeNativeLeaf(id),leafId);
 await project.getByRole('button',{name:'Project from note',exact:true}).waitFor();

 await page.evaluate(async()=>{
  for(let index=0; index<9; index++){
   const snapshot=window.uiReview.snapshot();
   const id='embed-'+index;
   const title=index===0 ? 'A'.repeat(180) : 'Long task '+index;
   window.uiReview.replaceTasks([...snapshot.tasks,{id,path:id+'.md',title,status:'open',lists:[],related:['Reference.md'],due:'2026-11-09'}]);
  }
 });
 await project.getByRole('button',{name:'Show all (11)',exact:true}).waitFor();
 await daily.getByRole('button',{name:'Add task',exact:true}).click();
 await dailyInput.fill('ZZZ new task past the preview limit');
 await dailyInput.press('Enter');
 await daily.getByRole('button',{name:'Show all (12)',exact:true}).waitFor();
 const newTask = daily.getByRole('button',{name:'ZZZ new task past the preview limit',exact:true});
 await newTask.waitFor();
 assert.equal(await daily.getByRole('checkbox').count(),8);
 assert.ok(await newTask.evaluate(el=>el===el.ownerDocument.activeElement));
 assert.equal(await project.getByRole('checkbox').count(),8);
 const long = await project.getByRole('button',{name:'A'.repeat(180),exact:true}).boundingBox();
 assert.ok(long.height > (compact ? 44 : 40), 'Long labels must wrap and stay fully readable');

 if (compact) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
 await page.screenshot({path:join(artifactDir,compact?'embedded-compact.png':'embedded-desktop.png'),fullPage:true});
 await project.getByRole('button',{name:'Show all (11)',exact:true}).click();
 await page.getByRole('heading',{name:'Tasks for Reference',exact:true}).waitFor();
 await page.evaluate(()=>window.showInsertTaskList());
 const insert = page.getByRole('dialog',{name:'Insert task list'});
 await insert.getByRole('button',{name:/Scheduled for this date 9 Nov 2026/}).waitFor();
 const option = insert.getByRole('button',{name:'Linked to this note',exact:true});
 assert.ok((await option.boundingBox()).height >= 44);
 await insert.getByRole('button',{name:/Replace task table/}).click();
 await insert.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.getFixtureNoteSource()),'Project notes.\n\n'+'\x60\x60\x60todo-task-list\nrelated\n\x60\x60\x60\n');
 return { sharedRows:true, sharedPriority:true, singleContextMenu:true, keyboardCompletion:true, sharedUpdates:true,
  undo:true, fullComposer:true, bothCreateContexts:true, previewOverflow:true, changedDate:true, cancelFocus:true,
  opensDetail:true, longTitles:true, fullList:true, insertDialog:true };
}


export async function embeddedShowcase(page, artifactDir, compact) {
 await page.clock.setFixedTime(new Date(2026,10,9,12));
 await page.evaluate(mode=>{
  const tasks=[
   { id:'approval', title:'Approve newsletter', status:'open', due:'2026-11-08', related:['Reference.md'] },
   { id:'copy', title:'Review landing page copy', status:'in-progress', important:true, due:'2026-11-09', related:['Reference.md'] },
   { id:'metrics', title:'Review launch metrics', status:'open', due:'2026-11-09', related:['Reference.md'],
    repeatRule:{ cadence:'weekly', interval:1, anchor:'2026-11-09', weekdays:[1] } },
   { id:'test', title:'Verify the sign-up flow', status:'open', related:['Reference.md'] },
   { id:'send', title:'Send the rollout checklist', status:'open', due:'2026-11-09', related:[] },
  ].map(task=>({...task,path:task.id+'.md',lists:[]}));
  window.uiReview.replaceTasks(tasks);
  window.mountEmbeddedFixtures(mode);
 },compact?'compact':'desktop');
 await page.getByRole('region',{name:'Linked tasks'}).getByRole('button',{name:'Review landing page copy',exact:true}).waitFor();
 const project = page.getByRole('region',{name:'Linked tasks'});
 const measurements = await project.locator('.todo-task').evaluateAll(rows => rows.map(row => {
  const middle = el => { const rect=el.getBoundingClientRect(); return rect.top + rect.height/2; };
  return [row.getBoundingClientRect().height, middle(row.querySelector('.todo-check input')) - middle(row),
   middle(row.querySelector('.todo-important svg')) - middle(row)];
 }));
 assert.ok(measurements.every(([height, circle, star]) =>
  height === measurements[0][0] && Math.abs(circle) < 1 && Math.abs(star) < 1), JSON.stringify(measurements));
 if (!compact) {
  await page.screenshot({path:join(artifactDir,'task-list-desktop.png'),fullPage:true});
 }
 await project.getByRole('button',{name:'Add task',exact:true}).click();
 const title = project.getByRole('textbox',{name:'Task name'});
 await title.fill('Check the welcome email');
 assert.equal(await title.evaluate(el => getComputedStyle(el).fontFamily),
  await project.evaluate(el => getComputedStyle(el).fontFamily));
 await project.getByRole('button',{name:'Important new task'}).click();
 const button = await project.getByRole('button',{name:'Add',exact:true}).boundingBox();
 assert.ok(button.y >= (await title.boundingBox()).y + (await title.boundingBox()).height);
 if (compact) assert.ok(button.height >= 44);
 await page.mouse.move(0,0);
 await page.screenshot({path:join(artifactDir,compact?'task-list-mobile.png':'task-form-desktop.png'),fullPage:true});
}
