import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function recoveryStorageChecks(page, artifactDir, mobile) {
 const detailTitle = page.getByRole('textbox',{name:'Task name',exact:true});
 await page.locator('[data-task-id="one"] .todo-task-content').click();
 await detailTitle.waitFor();
 const original = await detailTitle.inputValue();
 const title = 'Rozpracováno: čerstvý titulek';
 await page.evaluate(mobile => {
  window.failDolithDraftStorage(true);
  Object.defineProperty(navigator,'clipboard',{ configurable:true, value: {
   async writeText(text) {
    if (mobile) throw Error('Synthetic clipboard denial');
    window.dolithCopiedDrafts = text;
   },
  } });
 }, mobile);
 await detailTitle.fill(title);
 const warning = page.locator('.todo-draft-storage');
 const alert = warning.getByRole('alert');
 await alert.waitFor();
 assert.match(await alert.textContent(),/Copy your drafts/);
 const copy = warning.getByRole('button',{name:'Copy unsaved drafts',exact:true});
 assert.equal(await page.evaluate(()=>window.uiReview.flush()),false);
 assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').title),original);
 if (mobile) await copy.tap();
 else { await copy.focus(); await page.keyboard.press('Enter'); }
 if (mobile) {
  const box = warning.getByRole('textbox',{name:'Unsaved draft text',exact:true});
  await box.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Unsaved draft text');
  const data = JSON.parse(await box.inputValue());
  assert.equal(data.drafts[0].title,title);
  assert.equal(await box.getAttribute('readonly'),'');
  assert.ok((await copy.boundingBox()).height >= 44);
  assert.ok(await warning.evaluate(node=>node.getBoundingClientRect().right<=window.innerWidth));
 } else {
  const status = warning.getByRole('status');
  await status.waitFor();
  assert.equal(await status.textContent(),'Drafts copied.');
  assert.equal(await page.evaluate(()=>JSON.parse(window.dolithCopiedDrafts).drafts[0].title),title);
 }
 await page.screenshot({path:join(artifactDir,mobile?'draft-fallback-mobile.png':'draft-copied-desktop.png')});
 await page.evaluate(()=>window.failDolithDraftStorage(false));
 assert.equal(await page.evaluate(()=>window.uiReview.flush()),true);
 await warning.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').title),title);
 return { copyByKeyboard:!mobile, deniedClipboardFallsBack:mobile, preservedOriginalUntilRetry:true };
}
