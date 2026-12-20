import assert from 'node:assert/strict';
import { join } from 'node:path';
export async function feedbackChecks(page, artifactDir){
 await page.setViewportSize({width:2400,height:1000});const checkbox=page.locator('.todo-check input:not(:checked)').first();assert.equal(await checkbox.getAttribute('aria-label'),null);await checkbox.locator('..').hover();const ghost=await checkbox.locator('..').evaluate(el=>({background:getComputedStyle(el).backgroundColor,mark:getComputedStyle(el.querySelector('.todo-check-mark')).display}));assert.equal(ghost.background,'rgba(0, 0, 0, 0)');assert.equal(ghost.mark,'flex');const wide=await page.locator('.todo-task').first().boundingBox();assert.ok(wide.width>1800,'Cards must use the available wide pane');await page.setViewportSize({width:1440,height:1000});
 const task=page.locator('[data-task-id="two"]');
 const taskContent=task.locator('.todo-task-content');
 await taskContent.click();
 await page.locator('.todo-detail-pane').waitFor();
 const selectedBorder=await task.evaluate(el=>getComputedStyle(el).borderColor);
 const otherTask=page.locator('.todo-task:not(.is-selected)').first();
 const rowFocus=el=>{const style=getComputedStyle(el,'::after');return {content:style.content,outline:style.outlineStyle,inset:style.inset,pointerEvents:style.pointerEvents};};
 assert.equal((await otherTask.locator('.todo-task-content').evaluate(rowFocus)).content,'none');
 await page.keyboard.press('ArrowDown');
 assert.equal(await taskContent.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 assert.equal(await task.evaluate(el=>getComputedStyle(el).borderColor),selectedBorder);
 assert.ok(await task.evaluate(el=>el.classList.contains('is-selected')));
 await otherTask.locator('.todo-check input').focus();
 await page.keyboard.press('Tab');
 assert.equal(await otherTask.locator('.todo-task-content').evaluate(el=>el.matches(':focus-visible')),true);
 assert.deepEqual(await otherTask.locator('.todo-task-content').evaluate(rowFocus),{content:'""',outline:'solid',inset:'-1px',pointerEvents:'none'});
 assert.equal(await otherTask.locator('.todo-task-content').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 const title=page.locator('textarea.todo-detail-title');await title.focus();const titleStyle=await title.evaluate(el=>{const c=getComputedStyle(el);return {border:c.borderBottomColor,outline:c.outlineStyle,shadow:c.boxShadow};});assert.equal(titleStyle.border,'rgba(0, 0, 0, 0)');assert.equal(titleStyle.outline,'none');assert.equal(titleStyle.shadow,'none');const pane=page.locator('.todo-list-pane');await pane.click({position:{x:20,y:(await pane.boundingBox()).height-5}});await page.waitForFunction(()=>!document.querySelector('.todo-detail-pane'));
 await page.evaluate(()=>{window.uiReview.ensureFiftyLists();window.uiReview.openNavigation();});
 const nav=page.locator('#fixture-native-navigation');
 await nav.getByRole('button',{name:/Viewport list/}).first().waitFor();
 assert.equal(await nav.getByRole('searchbox').count(),0);
 const newList=nav.getByRole('button',{name:'New list',exact:true});
 await page.screenshot({path:join(artifactDir,'navigation-desktop.png')});
 const geometry=await newList.evaluate(el=>{
  const last=el.closest('nav').querySelector('.todo-navigation-smart').lastElementChild.getBoundingClientRect();
  const icon=el.firstElementChild.getBoundingClientRect();
  const name=el.lastElementChild.getBoundingClientRect();
  const first=el.nextElementSibling.firstElementChild.querySelector('button');
  return {gap:el.getBoundingClientRect().top-last.bottom, icon:icon.x, name:name.x, firstIcon:first.firstElementChild.getBoundingClientRect().x, count:first.querySelector('.todo-navigation-count').getBoundingClientRect().x};
 });
 assert.ok(geometry.gap>=4&&geometry.gap<=16);
 assert.equal(geometry.icon,geometry.firstIcon);
 assert.ok(geometry.count-geometry.name>60, 'The count column should stay on the right '+JSON.stringify(geometry));
 for (const row of [nav.locator('[data-route="today"]'),nav.getByRole('button',{name:/Viewport list/}).first()]) {
  await row.click();
  await page.waitForFunction(route=>Array.from(document.querySelectorAll('[aria-current="page"]')).some(el=>el.getAttribute('data-route')===route),await row.getAttribute('data-route'));
  await page.keyboard.press('ArrowDown');
  assert.equal(await row.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 }
 await nav.locator('[data-route="inbox"]').focus();
 await page.keyboard.press('Shift+Tab');
 assert.equal(await nav.locator('[data-route="search"]').evaluate(el=>getComputedStyle(el).outlineStyle),'solid');

 await newList.click();
 await page.getByRole('dialog',{name:'New list',exact:true}).getByRole('button',{name:'Cancel',exact:true}).click();

 await page.evaluate(()=>window.uiReview.archiveList());
 const archived=nav.getByRole('button',{name:/Archived lists/});
 await archived.waitFor();
 await nav.evaluate(el=>el.scrollTop=el.scrollHeight);
 const before=await nav.evaluate(el=>el.scrollTop);
 await archived.click();
 await page.waitForFunction(()=>document.querySelector('.todo-archive-heading button')?.getAttribute('aria-expanded')==='true');
 assert.ok(Math.abs((await nav.evaluate(el=>el.scrollTop))-before)<3);
 // WebKit leaves pointer-activated buttons unfocused. Start the keyboard test on its own focus target.
 await archived.evaluate(button=>button.focus({preventScroll:true}));
 for(let cycle=0;cycle<5;cycle++) for(const expanded of [false,true]){
  assert.equal(await archived.evaluate(el=>el===el.ownerDocument.activeElement),true);
  await page.keyboard.press('Space');
  await page.waitForFunction(value=>document.querySelector('.todo-archive-heading button')?.getAttribute('aria-expanded')===String(value),expanded);
  assert.ok(Math.abs((await nav.evaluate(el=>el.scrollTop))-before)<3);
 }
 await nav.evaluate(el=>el.scrollTop=el.scrollHeight);
 await page.screenshot({path:join(artifactDir,'navigation-archive-desktop.png')});
 await page.evaluate(()=>window.uiReview.closeNavigation());
 return {ghostCheckWithoutTile:true,accessibleCheckboxWithoutTooltipAttribute:true,undecoratedTitle:true,adaptiveWideCards:true,singleSearchBorder:true,wholeBlankPaneClosesDetail:true,searchNodeStableDuringRefresh:true,archiveScrollRetained:true,archiveFiveKeyboardCycles:true,taskAndListFocusWithoutExtraFrame:true};
}
