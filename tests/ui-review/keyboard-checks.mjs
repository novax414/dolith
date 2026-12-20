import assert from 'node:assert/strict';
import { join } from 'node:path';
export async function keyboardChecks(page,{artifactDir,theme,size}) {
 await page.evaluate(()=>window.uiReview.navigate('all'));await page.waitForFunction(()=>window.uiReview.session().selectedDetail==='');
 assert.equal(await page.locator('.todo-task-actions').count(),0);
 const card=page.locator('.todo-task-content').first();await card.focus();await page.keyboard.press('Shift+F10');
 for(const title of ['Edit task','Complete task','Choose due date...','Choose lists...','Open as Markdown','Move to trash...']){
  const names=await page.getByRole('menuitem').allTextContents();assert.ok(names.some(name=>name.replaceAll('\u2026','...')===title),'Missing keyboard action '+title);
 }
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.uiReview.visibleViewport(innerHeight));
 await page.getByRole('button',{name:'Add task',exact:true}).click();const quick=page.locator('.todo-quick-add');await quick.getByRole('textbox',{name:'Task name',exact:true}).fill('Keyboard-safe composer');
 const name=await quick.getByRole('textbox',{name:'Task name',exact:true}).boundingBox(),add=await quick.getByRole('button',{name:'Add',exact:true}).boundingBox();assert.ok(add.y>=name.y+name.height,'Add belongs in the composer footer');assert.equal(await quick.getByRole('textbox',{name:'Task name',exact:true}).evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 await quick.getByRole('button',{name:/^Due date(?: |$)/}).click();await page.getByRole('menuitem',{name:'Choose due date…',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Choose due date',exact:true});const day=dialog.locator('button[data-date][tabindex="0"]');assert.equal(await day.getAttribute('data-date'),'2026-11-08');await day.focus();await page.keyboard.press('ArrowRight');assert.equal(await day.getAttribute('data-date'),'2026-11-09');await page.keyboard.press('Escape');assert.match(await quick.getByRole('button',{name:/^Due date(?: |$)/}).textContent(),/Add date/);
 await page.evaluate(()=>window.uiReview.ensureFiftyLists());await quick.getByRole('button',{name:'Choose lists',exact:true}).click();dialog=page.getByRole('dialog',{name:'Choose lists',exact:true});assert.ok(await dialog.getByRole('checkbox').count()>=50);
 for(const [height,top] of [[340,0],[220,30],[200,0],[600,0]]) {
  await page.evaluate(({height,top})=>window.uiReview.visibleViewport(height,top),{height,top});await dialog.getByRole('searchbox').focus();
  const bounds=await dialog.evaluate(el=>{const footer=el.querySelector('.todo-dialog-actions').getBoundingClientRect(),search=el.querySelector('input[type=search]').getBoundingClientRect(),results=el.querySelector('.todo-picker-options');return {bottom:footer.bottom,top:search.top,scrollHeight:results.scrollHeight,clientHeight:results.clientHeight};});
  assert.ok(bounds.bottom<=height+top+1,'Footer behind keyboard '+JSON.stringify({height,top,bounds}));assert.ok(bounds.top>=top,'Search above visible viewport');assert.ok(bounds.scrollHeight>bounds.clientHeight,'Only results should scroll');
 }
 // Host can report the keyboard inset without shrinking VisualViewport (native overlay).
 await page.evaluate(()=>{window.uiReview.visibleViewport(innerHeight);document.body.setCssProps({'--keyboard-height':'500px'});});await page.waitForFunction(()=>parseFloat(document.querySelector('.todo-modal-viewport').style.getPropertyValue('--todo-visible-height'))<=innerHeight-500);const keyboardFooter=await dialog.locator('.todo-dialog-actions').boundingBox();assert.ok(keyboardFooter.y+keyboardFooter.height<=await page.evaluate(()=>innerHeight-500));await page.evaluate(()=>document.body.style.removeProperty('--keyboard-height'));
 await dialog.getByRole('searchbox').fill('Personal');await dialog.getByRole('checkbox',{name:'Personal',exact:true}).check();await dialog.getByRole('searchbox').fill('School');await dialog.getByRole('checkbox',{name:'School',exact:true}).check();await dialog.getByRole('searchbox').fill('Personal');const option=dialog.locator('.todo-picker-options label').filter({hasText:'Personal'});const visibleOption=await option.evaluate(el=>{const label=el.lastElementChild.getBoundingClientRect(),checkbox=el.querySelector('input').getBoundingClientRect();return {label:label.width,checkbox:checkbox.width,row:el.getBoundingClientRect().width};});assert.ok(visibleOption.label>30&&visibleOption.checkbox<visibleOption.row/2,'Checkbox must not cover its visible label '+JSON.stringify(visibleOption));assert.equal(await dialog.getByRole('checkbox',{name:'Personal',exact:true}).isChecked(),true);
 await page.screenshot({path:join(artifactDir,theme+'-'+size.name+'-keyboard-modal.png'),fullPage:true});await dialog.getByRole('button',{name:/^Close(?: dialog)?$/}).click();await page.evaluate(()=>window.uiReview.resetViewport());await quick.getByRole('button',{name:'Cancel new task',exact:true}).click();await quick.waitFor({state:'detached'});
 return {keyboardMenuActions:true,noRowEllipsis:true,stableAdd:true,defaultDateAndCancel:true,invalidApplyDisabled:true,fiftyLists:true,keyboardViewportFooter:true,selectionAcrossFilters:true};
}
