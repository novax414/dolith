import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function settingsChecks(page, artifacts, width) {
 const compact = width < 600;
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
 await page.getByText('Includes older overdue tasks.').waitFor();
 await page.getByRole('checkbox',{name:'Select Older task',exact:true}).waitFor();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await chooseDisplay('Calendar');
 assert.equal(await page.locator('.todo-planner-weekdays span').first().textContent(), 'Sun');
 await chooseDisplay('Reset view options');
 await page.getByRole('button',{name:'Older task',exact:true}).waitFor();
 assert.equal(await page.locator('.todo-task-description-preview').count(),0);
 await page.getByRole('button',{name:'Add task',exact:true}).click();
 await page.getByRole('button',{name:/^Due date(?: |$)/}).click();
 await page.getByRole('menuitem',{name:'Pick a date...',exact:true}).click();
 assert.equal(await page.locator('.todo-calendar-weekday').first().textContent(), 'Sun');
 const dialog = await page.getByRole('dialog', { name: 'Choose date' }).boundingBox();
 assert.ok(dialog && dialog.x >= 0 && dialog.x + dialog.width <= width + 1, JSON.stringify(dialog));
 const active = page.locator('.todo-calendar-grid button[tabindex="0"]');
 await active.press('End');
 assert.equal(await active.getAttribute('data-date'), '2026-11-14');
 await active.press('Home');
 assert.equal(await active.getAttribute('data-date'), '2026-11-08');
 await page.screenshot({path:join(artifacts, 'sunday-picker-' + width + '.png')});
}
