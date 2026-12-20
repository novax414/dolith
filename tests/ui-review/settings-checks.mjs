import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function settingsChecks(page, artifacts, width) {
 const compact = width < 600;
 await page.evaluate(()=>window.uiReview.openNavigation());
 await page.getByRole('button',{name:'New list', exact:true}).click();
 await page.getByRole('dialog',{name:'New list',exact:true}).getByRole('switch',{name:'Smart list',exact:true}).check();
 const form = page.locator('.todo-smart-form');
 const title = form.getByRole('textbox',{name:'List name',exact:true});
 await title.click();
 await title.fill('Práce na tento týden');
 await title.press('Tab');
 const mode = form.getByRole('switch',{name:'Smart list',exact:true});
 assert.ok(await mode.evaluate(el=>el === document.activeElement));
 await mode.press('Tab');
 const add = form.getByRole('button',{name:'Add filter',exact:true});
 assert.ok(await add.evaluate(el=>el===document.activeElement));
 await add.click();
 await page.getByRole('menuitem',{name:'List',exact:true}).click();
 await add.click();
 await page.getByRole('menuitem',{name:'Title contains',exact:true}).click();
 const filter = form.getByLabel('Title contains',{exact:true});
 assert.ok(await filter.evaluate(el=>el === document.activeElement));
 await filter.fill('Projekt');
 await filter.press('Tab');
 await page.keyboard.press('Tab');
 assert.ok(await form.locator('.todo-filter-row label button').evaluate(el=>el===document.activeElement));
 await page.evaluate(()=>document.body.classList.replace('theme-dark','theme-light'));
 await add.focus();
 await page.locator('.todo-plugin-modal').screenshot({path:join(artifacts,'filter-focus-'+width+'.png')});
 await page.setViewportSize({width,height:340});
 for (const field of [title,filter,form.locator('.todo-filter-row label button'),add,form.getByRole('button',{name:'Create'})]) {
  await field.focus();
  await field.scrollIntoViewIfNeeded();
  const result = await field.evaluate(el=>{
   const isTitle = el.classList.contains('todo-list-name');
   const style = getComputedStyle(el);
   const area = el.closest('.modal-content').getBoundingClientRect();
   const box = el.getBoundingClientRect();
   return { inside:box.top>=area.top-1 && box.bottom<=area.bottom+1 && box.right<=area.right+1 && box.left>=area.left-1,
    expectedFocus:el===document.activeElement && (isTitle
     ? style.caretColor===style.color && style.outlineStyle==='none' && style.boxShadow==='none' &&
       style.borderBottomWidth==='0px' && getComputedStyle(el.parentElement).boxShadow==='none'
     : style.outlineStyle==='solid' && parseFloat(style.outlineOffset)<=-2) };
  });
  assert.ok(result.inside && result.expectedFocus,JSON.stringify(result));
 }
 await form.getByRole('button',{name:'Cancel'}).click();
 await page.evaluate(()=>{
  window.uiReview.closeNavigation();
  document.body.classList.replace('theme-light','theme-dark');
 });
 await page.setViewportSize({width,height:820});
 const sunday = await page.evaluate(()=>new Intl.DateTimeFormat('en-GB',{weekday:'short'}).format(new Date(2026,10,8,12)));
 const display = page.getByRole('button', { name: compact ? 'Task view options' : 'Display options', exact: true });
 const chooseDisplay = async name => {
  await display.click();
  if (compact) await page.getByRole('menuitem', { name: /^View · / }).click();
  await page.getByRole('menu').getByText(name, { exact: true }).click();
 };
 const tasks = [
  { id: 'preview-old', title: 'Older task', due: '2026-10-28' },
  { id: 'preview-edge', title: 'Boundary task', due: '2026-11-01' },
  { id: 'preview-today', title: 'Today task', due: '2026-11-08' },
 ].map(task => ({ ...task, path: task.id + '.md', lists: [], related: [], status: 'open' }));
 await page.evaluate(tasks => {
  window.uiReview.replaceTasks(tasks);
  window.uiReview.setBody('preview-old', '## A **bold** plan with [[Reference|the note]].\n\nSecond paragraph');
  window.uiReview.setSundayStart();
  window.uiReview.navigate('today');
 }, tasks);
 await page.getByRole('button', { name:'Older task', exact:true }).waitFor();
 assert.equal(await page.locator('.todo-task-description-preview').count(), 0);
 await chooseDisplay('Show description preview');
 await page.locator('.todo-task-description-preview').first().waitFor();
 const preview = page.getByRole('button',{name:'Older task',exact:true}).locator('.todo-task-description-preview');
 await preview.getByText('bold',{exact:true}).waitFor();
 assert.equal((await preview.textContent()).trim(), 'A bold plan with the note.');
 assert.equal(await preview.locator('strong').count(), 1);
 assert.equal(await preview.locator('a,h2').count(), 0);
 await chooseDisplay('Overdue: Last 7 days');
 await page.getByText('1 older overdue task hidden').waitFor();
 assert.equal(await page.getByRole('button', {name:'Older task',exact:true}).count(), 0);
 await page.getByRole('button', {name:'Boundary task',exact:true}).waitFor();
 await page.screenshot({path:join(artifacts, 'display-options-' + width + '.png')});
 await page.getByRole('button',{name:'Show older',exact:true}).click();
 await page.getByRole('button',{name:'Older task',exact:true}).waitFor();
 await page.getByRole('button',{name:'Hide older',exact:true}).click();
 if (compact) await display.click();
 await page.getByRole(compact ? 'menuitem' : 'button', { name: 'Reschedule tasks', exact: true }).click();
 await page.getByText('Includes 1 older overdue task').waitFor();
 await page.getByRole('checkbox',{name:'Select Older task',exact:true}).waitFor();
 await page.getByRole('button',{name:'Close selection',exact:true}).click();
 await chooseDisplay('Calendar');
 assert.equal(await page.locator('.todo-planner-weekdays span').first().textContent(), sunday);
 await chooseDisplay('Reset view options');
 await page.getByRole('button',{name:'Older task',exact:true}).waitFor();
 assert.equal(await page.locator('.todo-task-description-preview').count(),0);
 await page.getByRole('button',{name:'Add task',exact:true}).click();
 await page.getByRole('button',{name:/^Due date(?: |$)/}).click();
 await page.getByRole('menuitem',{name:'Choose due date…',exact:true}).click();
 assert.equal(await page.locator('.todo-calendar-weekday').first().textContent(), sunday);
 const dialog = await page.getByRole('dialog', { name: 'Choose due date' }).boundingBox();
 assert.ok(dialog && dialog.x >= 0 && dialog.x + dialog.width <= width + 1, JSON.stringify(dialog));
 const active = page.locator('.todo-calendar-grid button[tabindex="0"]');
 await active.press('End');
 assert.equal(await active.getAttribute('data-date'), '2026-11-14');
 await active.press('Home');
 assert.equal(await active.getAttribute('data-date'), '2026-11-08');
 await page.screenshot({path:join(artifacts, 'sunday-picker-' + width + '.png')});
}
