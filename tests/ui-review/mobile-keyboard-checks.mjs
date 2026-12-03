import assert from 'node:assert/strict';

const setViewport = (page,height,top=0) => page.evaluate(({height,top})=>window.uiReview.visibleViewport(height,top),{height,top});

async function staysAboveKeyboard(field,bottom,top=0) {
 await field.evaluate((input,{bottom,top})=>new Promise((resolve,reject)=>{
  const deadline=performance.now()+2000;
  const check=()=>{
   const bounds=input.getBoundingClientRect();
   if (document.activeElement===input && bounds.bottom<=bottom+1 && bounds.top>=top-1) return resolve();
   if (performance.now()>deadline) return reject(Error(JSON.stringify({top:bounds.top,bottom:bounds.bottom,keyboardTop:bottom,focused:document.activeElement===input})));
   window.requestAnimationFrame(check);
  };
  check();
 }), {bottom,top});
}

export async function mobileKeyboardChecks(page) {
 await page.evaluate(()=>window.startMobileFieldVisibility());
 await page.addStyleTag({content:`
  .fixture-host .view-content.fixture-keyboard-short-view {height:245px}
  .fixture-mobile-settings {position:fixed;inset:0;z-index:30;overflow-y:auto;box-sizing:border-box}
  .fixture-mobile-settings .todo-data-folder-setting {display:block;margin-top:460px}
 `});
 const height=page.viewportSize().height;
 const view=page.locator('.fixture-host .obsidian-todo-view');
 const task=page.getByRole('form',{name:'Task details'});
 const addStep=task.getByRole('button',{name:'Add step',exact:true});
 const step=task.getByRole('textbox',{name:'Step name',exact:true});
 const preview=task.getByRole('group',{name:'Description',exact:true});
 const description=task.getByRole('textbox',{name:'Description',exact:true});

 await setViewport(page,height);
 await addStep.tap();
 await step.waitFor();
 await setViewport(page,265);
 await staysAboveKeyboard(step,265);
 assert.ok(await view.evaluate(el=>el.scrollTop)>0);
 await page.keyboard.insertText('First mobile step');
 await page.keyboard.press('Enter');
 await task.getByRole('button',{name:'First mobile step',exact:true}).waitFor();
 await staysAboveKeyboard(step,265);
 // Simulate the host independently shrinking its scrollport without a viewport event.
 await setViewport(page,height);
 await view.evaluate(el=>el.classList.add('fixture-keyboard-short-view'));
 await staysAboveKeyboard(step,269);
 await page.keyboard.insertText('Second mobile step');
 await page.keyboard.press('Enter');
 await task.getByRole('button',{name:'Second mobile step',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 await view.evaluate(el=>el.classList.remove('fixture-keyboard-short-view'));

 await setViewport(page,height);
 await preview.tap();
 await description.waitFor();
 // Simulate a host that reports the keyboard through CSS while VisualViewport stays unchanged.
 await page.evaluate(height=>document.body.style.setProperty('--keyboard-height',(height-275)+'px'),height);
 await staysAboveKeyboard(description,275);
 const lines=Array.from({length:28},(_,i)=>'Description line '+(i+1)).join('\n');
 await page.keyboard.insertText(lines);
 await staysAboveKeyboard(description,275);
 await description.evaluate(el=>new Promise(resolve=>el.ownerDocument.defaultView.requestAnimationFrame(resolve)));
 const editor=await description.evaluate(el=>({scroll:el.scrollTop,text:el.scrollHeight,height:el.clientHeight}));
 assert.ok(editor.scroll>0 && editor.scroll+editor.height>=editor.text-2, JSON.stringify(editor));
 await page.keyboard.insertText('\nA final line');
 await staysAboveKeyboard(description,275);
 assert.match(await description.inputValue(),/A final line$/);
 await description.evaluate(el=>el.blur());
 assert.equal(await view.evaluate(el=>el.style.paddingBottom),'');
 await page.evaluate(()=>document.body.style.removeProperty('--keyboard-height'));

 await setViewport(page,height);
 await page.evaluate(()=>window.openFixtureEditList());
 const modal=page.getByRole('dialog',{name:'Edit list',exact:true});
 const listDescription=modal.locator('textarea');
 await listDescription.tap();
 await setViewport(page,250,18);
 await staysAboveKeyboard(listDescription,268,18);
 await page.keyboard.insertText(lines+'\nEnd of list description');
 assert.match(await listDescription.inputValue(),/End of list description$/);
 await page.keyboard.press('Escape');
 await modal.waitFor({state:'hidden'});
 await setViewport(page,height);

 await page.evaluate(()=>window.openFixtureQuickAdd());
 const capture=page.getByRole('dialog',{name:'Quick add task',exact:true});
 const title=capture.getByRole('textbox',{name:'Task name',exact:true});
 await title.tap();
 await setViewport(page,250);
 await staysAboveKeyboard(title,250);
 await page.keyboard.insertText('Keyboard remains visible');
 assert.equal(await title.inputValue(),'Keyboard remains visible');
 await page.keyboard.press('Escape');
 await capture.waitFor({state:'hidden'});
 await setViewport(page,height);
 await page.evaluate(()=>{
  const settings=document.createElement('div');
  settings.className='vertical-tab-content fixture-mobile-settings';
  const controls=document.createElement('label');
  controls.className='todo-data-folder-setting';
  const input=document.createElement('input');
  input.setAttribute('aria-label','Data folder path');
  controls.append(input);
  settings.append(controls);
  document.body.append(settings);
 });
 const folder=page.getByRole('textbox',{name:'Data folder path',exact:true});
 await folder.tap();
 await setViewport(page,280);
 await staysAboveKeyboard(folder,280);
 await page.keyboard.insertText('Plugins/ToDo');
 assert.equal(await folder.inputValue(),'Plugins/ToDo');
 await folder.evaluate(el=>el.blur());
 await page.locator('.fixture-mobile-settings').evaluate(el=>el.remove());
 await page.evaluate(()=>window.uiReview.resetViewport());
}