import assert from 'node:assert/strict';
export async function externalRenameChecks(page) {
 const row = page.locator('[data-task-id="two"] .todo-task-content');
 await row.click();
 const detail = page.getByRole('form', { name: 'Task details', exact: true });
 const title = detail.getByRole('textbox', { name: 'Task name', exact: true });
 await title.waitFor();
 const selectedKey = await page.evaluate(() => window.uiReview.editor().session.selectedDetail);
 const draftPath = key => window.uiReview.editor().session.details[key]?.document.task.path;
 const firstPath = 'ToDo/Tasks/Renamed externally.md';
 await page.evaluate(path => window.uiReview.renameTask('two', path, true), firstPath);
 assert.equal(await page.evaluate(draftPath, selectedKey), firstPath);
 await detail.getByRole('group', { name: 'Description', exact: true }).click();
 const description = detail.getByRole('textbox', { name: 'Description', exact: true });
 await description.fill('Draft during an external move');
 await description.press('Home');
 const secondPath = 'ToDo/Tasks/Moved without rename event.md';
 await page.evaluate(path => window.uiReview.renameTask('two', path, false), secondPath);
 await page.waitForFunction(({ key, path }) => window.uiReview.editor().session.details[key]?.document.task.path === path, { key: selectedKey, path: secondPath });
 assert.equal(await description.inputValue(), 'Draft during an external move');
 assert.deepEqual(await description.evaluate(el => [el === el.ownerDocument.activeElement, el.selectionStart]), [true, 0]);
 assert.equal(await page.evaluate(() => window.uiReview.flush()), true);
 assert.equal(await page.evaluate(() => window.uiReview.body('two')), 'Draft during an external move');
 await detail.getByRole('button', { name: 'Tasks', exact: true }).click();
 await row.click();
 await detail.getByRole('group', { name: 'Description', exact: true }).getByText('Draft during an external move').waitFor();
 await page.evaluate(() => window.uiReview.holdSave());
 await title.fill('Title edited during an in-flight move');
 await page.evaluate(() => { void window.uiReview.flush(); });
 await page.waitForFunction(() => {
  const { pending, session } = window.uiReview.editor();
  return pending[session.selectedDetail];
 });
 const thirdPath = 'ToDo/Tasks/Moved while saving.md';
 await page.evaluate(path => window.uiReview.renameTask('two', path, true), thirdPath);
 await page.evaluate(() => window.uiReview.releaseSave());
 await detail.getByRole('alert').filter({ hasText: 'moved while saving' }).waitFor();
 assert.equal(await title.inputValue(), 'Title edited during an in-flight move');
 await detail.getByRole('button', { name: 'Retry saving', exact: true }).click();
 await page.waitForFunction(path => window.uiReview.snapshot().tasks.some(task => task.path === path && task.title === 'Title edited during an in-flight move'), thirdPath);
 await detail.getByRole('button', { name: 'Tasks', exact: true }).click();
 return { openDetailFollowsRenameEvent: true, snapshotOnlyMoveRetainsFocusAndDraft: true, writesToNewPath: true, pendingWriteCanRetryAfterMove: true };
}
export async function lifecycleChecks(page){
 const externalRename = await externalRenameChecks(page);
 // No explicit flush: the real text debounce must persist without replacing focus.
 await page.locator('[data-task-id="two"] .todo-task-content').click();const title=page.getByRole('textbox',{name:'Task name',exact:true});await title.fill('Debounced title');await page.clock.runFor(650);await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='two').title==='Debounced title');assert.equal(await title.evaluate(el=>el===el.ownerDocument.activeElement),true);
 await title.fill('Background title');await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='two').title==='Background title');await page.getByRole('button',{name:'Tasks',exact:true}).click();
 await page.evaluate(()=>window.uiReview.holdSave());
 const first=await page.evaluate(()=>window.uiReview.newNativeLeaf());const one=page.locator('#'+first);await one.locator('[data-task-id="two"] .todo-task-content').click();const firstDescription=one.getByRole('group',{name:'Description',exact:true});await firstDescription.focus();await page.keyboard.press('Enter');await one.getByRole('textbox',{name:'Description',exact:true}).fill('First leaf text');
 const state=await page.evaluate(id=>window.uiReview.nativeLeafState(id),first);
 assert.deepEqual(state.selectedTask,{id:'two',path:'ToDo/Tasks/Moved while saving.md'});
 assert.equal('detailSession' in state,false);
 assert.ok(!JSON.stringify(state).includes('First leaf text'));
 const second=await page.evaluate(state=>window.uiReview.newNativeLeaf(state),state);const two=page.locator('#'+second);await two.getByRole('group',{name:'Description',exact:true}).waitFor();const copy=await page.evaluate(id=>window.uiReview.nativeLeafState(id),second);assert.notEqual(state.editorId,copy.editorId,'A split leaf must not reuse the same recovery owner');
 await two.getByRole('group',{name:'Description',exact:true}).focus();await page.keyboard.press('Enter');await two.getByRole('textbox',{name:'Description',exact:true}).fill('Second leaf local recovery');await page.evaluate(()=>window.uiReview.releaseSave());await page.evaluate(id=>window.uiReview.closeNativeLeaf(id),first);assert.equal(await page.evaluate(()=>window.uiReview.body('two')),'First leaf text');await page.evaluate(id=>window.uiReview.closeNativeLeaf(id),second);
 const third=await page.evaluate(()=>window.uiReview.newNativeLeaf());const three=page.locator('#'+third);await three.getByRole('group',{name:'Description',exact:true}).waitFor();assert.match(await three.getByRole('group',{name:'Description',exact:true}).textContent(),/Second leaf local recovery/);assert.equal(await page.evaluate(()=>window.uiReview.body('two')),'First leaf text');assert.ok(await three.getByRole('button',{name:'Retry saving',exact:true}).count());
 await three.getByRole('button',{name:'Retry saving',exact:true}).click();await three.getByRole('alert').filter({hasText:'changed outside'}).waitFor();assert.equal(await page.evaluate(()=>window.uiReview.body('two')),'First leaf text');await page.evaluate(id=>window.uiReview.closeNativeLeaf(id),third);
 return {externalRename,debounceWithoutExplicitFlush:true,focusRetainedAcrossAcknowledgement:true,backgroundFlush:true,realViewCloseFlush:true,splitRecoveryOwnerUnique:true,closedLeafRecovery:true,noAutomaticRecoveryOverwrite:true,staleRecoveryRetryRefused:true};
}
