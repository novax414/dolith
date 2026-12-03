import { settingsChecks } from './settings-checks.mjs';
import { consistencyChecks } from './consistency-checks.mjs';
import { rescheduleChecks } from './reschedule-checks.mjs';
import { embeddedChecks, embeddedShowcase } from './embedded-checks.mjs';
import { stepsChecks } from './steps-checks.mjs';
import { feedbackChecks } from './feedback-checks.mjs';
import { lifecycleChecks } from './lifecycle-checks.mjs';
import { keyboardChecks } from './keyboard-checks.mjs';
import { polishChecks } from './polish-checks.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { disableReactDomScripts } from '../../scripts/disable-react-dom-scripts.mjs';

const toolsPath=process.env.PLAYWRIGHT_TOOLS||process.argv[2];
if(!toolsPath)throw Error('Pass isolated Playwright tools directory as first argument or PLAYWRIGHT_TOOLS.');
const require=createRequire(pathToFileURL(join(resolve(toolsPath),'package.json')));
const { chromium, webkit }=require('playwright');
const engine=process.env.UI_REVIEW_BROWSER ?? 'chromium';
if(engine!=='chromium'&&engine!=='webkit')throw Error('UI_REVIEW_BROWSER must be chromium or webkit.');
const executablePath=process.env.PLAYWRIGHT_EXECUTABLE || undefined;
const artifactDir=resolve(process.env.UI_REVIEW_OUTPUT || await mkdtemp(join(tmpdir(),'dolith-ui-review-')));
await mkdir(artifactDir,{recursive:true});const temporary=await mkdtemp(join(tmpdir(),'todo-ui-fixture-'));
const production = process.env.UI_REVIEW_PRODUCTION === '1';
await build({entryPoints:['tests/ui-review/fixture.tsx'],outfile:join(temporary,'fixture.js'),bundle:true,platform:'browser',format:'iife',alias:{obsidian:resolve('tests/ui-review/obsidian-mock.ts')},define:{'process.env.NODE_ENV':JSON.stringify(production ? 'production' : 'development')},plugins:production ? [disableReactDomScripts] : [],jsx:'automatic'});
let hostCss='';
const asarPath=process.env.OBSIDIAN_ASAR;
if(!asarPath)throw Error('Set OBSIDIAN_ASAR to the installed Obsidian ASAR.');
try{const archive=await readFile(asarPath);const header=JSON.parse(archive.subarray(16,16+archive.readUInt32LE(12)).toString());const entry=header.files['app.css'];const bytes=archive.subarray(8+archive.readUInt32LE(4)+Number(entry.offset),8+archive.readUInt32LE(4)+Number(entry.offset)+entry.size);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.integrity.hash,'Host CSS integrity');hostCss=bytes.toString();}catch(error){throw Error('Read-only host CSS extraction failed: '+error.message);}
const hostVersion = asarPath.match(/obsidian-([\d.]+)\.asar$/)?.[1] ?? 'local';
const pluginCss=await readFile('styles.css','utf8');
const fixtureCss=`.fixture-embedded{padding:12px;max-width:720px;margin-inline:auto}.fixture-embedded-showcase{padding:24px 16px;max-width:700px}.fixture-embedded-showcase h1{margin:0;font-size:28px;line-height:1.3}.fixture-embedded-showcase p{margin-block:8px 20px}.fixture-native-leaf{position:fixed;inset:24px 0 0 auto;width:min(600px,100vw);height:calc(100vh - 24px);background:var(--background-primary);z-index:30}.fixture-native-leaf.fixture-wide{width:min(1200px,100vw)}.fixture-native-leaf>.view-content{height:100%;overflow-y:auto}#fixture-native-navigation{width:280px;max-width:calc(100vw - 24px);position:fixed;inset:24px auto 0 0;overflow-y:auto;background:var(--background-secondary);z-index:20}.fixture-host-probe{position:fixed;left:-9999px}body{margin:0;font-family:Inter,Arial,sans-serif}.fixture-banner{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:11px/24px Arial;color:var(--text-muted);background:var(--background-secondary);padding:0 12px;height:24px;box-sizing:border-box}.fixture-host{height:calc(100vh - 24px)}.fixture-host>.workspace-leaf-content{height:100%;min-width:0}.fixture-host .view-content{height:100%;margin:0}.fixture-picker{max-width:min(420px,90vw);max-height:70vh;padding:16px;border:1px solid var(--background-modifier-border);background:var(--background-primary);color:var(--text-normal)}.fixture-picker input{width:100%}.fixture-picker>div{max-height:50vh;overflow:auto;display:grid;gap:4px;margin-top:8px}.fixture-picker::backdrop{background:#0005}.fixture-timed-notice{position:fixed;inset:16px 16px auto auto;z-index:40;background:var(--background-secondary);padding:12px}body.fixture-high-contrast{--background-primary:#000;--background-primary-alt:#090909;--background-secondary:#000;--text-normal:#fff;--text-muted:#eee;--interactive-accent:#ffdd00;--text-accent:#ffdd00;--background-modifier-border:#fff;--background-modifier-hover:#242424}`;
const browser=engine==='webkit' ? await webkit.launch({headless:true}) : await chromium.launch({headless:true,executablePath});
const findings=[];const errors=[];const checks=[];const adversarial={};
const focusSettings=process.env.UI_REVIEW_FOCUS==='settings';
const focusSmart=process.env.UI_REVIEW_FOCUS==='smart';
const focusEmbedded=process.env.UI_REVIEW_FOCUS==='embedded';
const focusReschedule=process.env.UI_REVIEW_FOCUS==='reschedule';
const focusConsistency=process.env.UI_REVIEW_FOCUS==='consistency';
const waitForCount=async(page,count)=>page.waitForFunction(expected=>window.uiReview.snapshot().tasks.length===expected,count);
const discardIfAsked=async(page)=>{const confirm=page.getByRole('dialog',{name:'Discard unsaved edits?',exact:true});if(await confirm.count())await confirm.getByRole('button',{name:'Discard edits',exact:true}).click();};
const cancelQuick=async(page)=>{await page.getByRole('button',{name:'Cancel new task',exact:true}).click();await discardIfAsked(page);};
const openDate=async(page)=>{await page.getByRole('button',{name:/^Due date(?: |$)/}).click();await page.getByRole('menuitem',{name:'Pick a date...',exact:true}).click();return page.getByRole('dialog',{name:'Choose date',exact:true});};
const selectCalendarDay=async(picker,value)=>{
 const calendar=picker.locator('.todo-calendar');
 await calendar.waitFor();
 const month=value.slice(0,7);
 for(let i=0;await calendar.getAttribute('data-month')!==month;i++){
  assert.ok(i<36,'Calendar month should be reachable');
  const earlier=(await calendar.getAttribute('data-month'))>month;
  await picker.getByRole('button',{name:earlier?'Previous month':'Next month',exact:true}).click();
 }
 await picker.locator('button[data-date="'+value+'"]').click();
 await picker.waitFor({state:'hidden'});
};
const setDate=async(page,value)=>selectCalendarDay(await openDate(page),value);
const readDate=async(page)=>{const picker=await openDate(page);const value=await picker.locator('button[data-date][aria-pressed="true"]').getAttribute('data-date');await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});return value;};
try{
 if (focusSettings) {
  for (const viewport of [{width:1100,height:820},{width:320,height:820}]) {
   const page=await browser.newPage({viewport, locale:'cs-CZ', hasTouch:viewport.width<600});
   await page.route('**/*',route=>route.abort());
   page.on('pageerror',error=>errors.push(error.message));
   await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="theme-dark"><div id="root"></div></body></html>');
   await page.clock.install({time:new Date(2026,10,8,12)});
   await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});
   await page.addScriptTag({path:join(temporary,'fixture.js')});
   await settingsChecks(page, artifactDir, viewport.width);
   adversarial['settings-' + viewport.width] = true;
   await page.close();
  }
 }
 if (!focusSettings && !focusEmbedded && !focusReschedule && !focusConsistency) {
 for(const theme of (focusSmart ? [] : ['dark','light','high-contrast']).filter(theme=>!process.env.UI_REVIEW_THEME||theme===process.env.UI_REVIEW_THEME))for(const size of [{name:'wide',width:1440,height:1000},{name:'narrow',width:390,height:844},{name:'split',width:340,height:844},{name:'small',width:320,height:844}]){
  const context=await browser.newContext({viewport:{width:size.width,height:size.height},deviceScaleFactor:1,hasTouch:size.width<=700,isMobile:size.width<=700});const page=await context.newPage();await page.route('**/*',route=>route.abort());page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="theme-${theme==='high-contrast'?'dark fixture-high-contrast':theme}${size.width<=700?' is-mobile is-phone is-ios':''}"><div id="root"></div></body></html>`);
  await page.clock.install({time:new Date(2026,10,8,12)});await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});await page.addScriptTag({path:join(temporary,'fixture.js')});
  const screenshot=async(name)=>page.screenshot({path:join(artifactDir,theme+'-'+size.name+'-'+name+'.png'),fullPage:true});
  const checkDateMenu=async(name)=>{await page.getByRole('button',{name:/^Due date(?: |$)/}).click();const menu=page.getByRole('menu');await menu.waitFor();const box=await menu.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=size.width+1);await screenshot(name);await page.keyboard.press('Escape');};
  await page.getByRole('button',{name:'Plan a quiet weekend',exact:true}).first().waitFor();await screenshot('list');
  await page.getByRole('button',{name:'Add task',exact:true}).click();
  let title=page.getByRole('textbox',{name:'Task name',exact:true});await title.fill('Quick add synthetic');
  await page.getByRole('button',{name:/^Due date(?: |$)/}).click();
  await page.getByRole('menuitem',{name:'Today',exact:true}).click();
  const todayPicker=await openDate(page);
  const todaySelected=todayPicker.locator('button[aria-current=date][aria-pressed=true]');
  await todaySelected.waitFor();
  assert.deepEqual(await todaySelected.evaluate(button=>{
   const day=button.querySelector('.todo-calendar-day'),style=getComputedStyle(day);
   return {outline:getComputedStyle(button).outlineStyle,border:getComputedStyle(day,'::before').borderTopColor,decoration:style.textDecorationLine,extra:getComputedStyle(day,'::after').content};
  }),{outline:'none',border:'rgba(0, 0, 0, 0)',decoration:'none',extra:'none'});
  await page.keyboard.press('Escape');
  await todayPicker.waitFor({state:'hidden'});
  await setDate(page,'2026-12-15');
  await page.getByRole('button',{name:'Choose lists',exact:true}).click();await page.getByRole('dialog').getByRole('searchbox').fill('School');await page.getByRole('dialog').getByRole('checkbox',{name:'School',exact:true}).check();await page.getByRole('dialog').getByRole('button',{name:'Apply',exact:true}).click();
  assert.equal(await title.inputValue(),'Quick add synthetic');await screenshot('quick-add');await checkDateMenu('quick-add-date-menu');
  await cancelQuick(page);assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.length),5);
  await page.getByRole('button',{name:'Add task',exact:true}).click();title=page.getByRole('textbox',{name:'Task name',exact:true});assert.equal(await title.inputValue(),'');await title.fill('Created through quick add');await page.getByRole('button',{name:'Add',exact:true}).click();await waitForCount(page,6);
  await page.getByRole('button',{name:'Plan a quiet weekend',exact:true}).first().click();title=page.getByRole('textbox',{name:'Task name',exact:true});await title.waitFor();await screenshot('detail');
  const detail=page.getByRole('form',{name:'Task details',exact:true});
  async function checkAnchor(dialog, trigger) {
   await dialog.waitFor();
   const overlay=page.locator('.todo-modal-viewport').filter({has:dialog});
   await overlay.waitFor();
   if(size.width<=700){assert.equal(await overlay.getAttribute('data-anchored'),null);return;}
   await overlay.locator('xpath=self::*[@data-anchored]').waitFor();
   const [box, anchor]=await Promise.all([dialog.boundingBox(),trigger.boundingBox()]);
   assert.ok(box && anchor);
   assert.ok(Math.abs(box.y - anchor.y - anchor.height - 6)<2 ||
    Math.abs(box.y + box.height - anchor.y + 6)<2,JSON.stringify({box,anchor}));
   assert.ok(box.x>=7 && box.x+box.width<=size.width-7);
  }
  const addList=detail.getByRole('button',{name:'Add list',exact:true});
  await addList.click();
  const listPicker=page.getByRole('dialog',{name:'Find a list',exact:true});
  await checkAnchor(listPicker,addList);
  await listPicker.getByRole('searchbox').fill('School');
  assert.equal(await listPicker.locator('button.todo-picker-option .todo-list-marker').count(),1);
  await listPicker.getByRole('button',{name:'School',exact:true}).click();
  await listPicker.waitFor({state:'hidden'});
  await detail.getByRole('button',{name:'Remove from list School',exact:true}).waitFor();
  const linkNote=detail.getByRole('button',{name:'Link note',exact:true});
  await linkNote.click();
  const notePicker=page.getByRole('dialog',{name:'Find a note',exact:true});
  await checkAnchor(notePicker,linkNote);
  const noteSearch=notePicker.getByRole('searchbox');
  await noteSearch.fill('Ideas');
  await noteSearch.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  assert.equal(await noteSearch.evaluate(el=>el===document.activeElement),true);
  await noteSearch.press('ArrowDown');
  await page.keyboard.press('Enter');
  await notePicker.waitFor({state:'hidden'});
  await detail.getByRole('button',{name:'Unlink note Ideas',exact:true}).waitFor();
  if(size.width>700){
   const card=page.locator('.todo-task.is-selected');
   for(const [item, name] of [[/Choose date/, 'Choose date'],[/Choose lists/, 'Choose lists']]){
    await card.click({button:'right'});
    await page.getByRole('menuitem',{name:item}).click();
    const dialog=page.getByRole('dialog',{name,exact:true});
    await checkAnchor(dialog,card);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
   }
  }
  const titleFont=await title.evaluate(element=>getComputedStyle(element).fontSize);
  const selectedStyle=await page.locator('.todo-task.is-selected').evaluate(element=>{const style=getComputedStyle(element);return {shadow:style.boxShadow,widths:[style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth]};});assert.equal(selectedStyle.shadow,'none','Selection must not have a thick inset stripe');assert.deepEqual(selectedStyle.widths,['1px','1px','1px','1px']);
  if(size.width<=700){const targets=await page.locator('.todo-detail .todo-date-action').evaluateAll(elements=>elements.map(element=>{const box=element.getBoundingClientRect();return {width:box.width,height:box.height};}));assert.ok(targets.every(target=>target.width>=44&&target.height>=44),'Mobile date targets must be at least 44px in both dimensions');}

  const metrics=await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,layout:document.querySelector('.todo-shell')?.dataset.layout,listVisible:!document.querySelector('.todo-list-pane')?.hidden,cardBackground:getComputedStyle(document.querySelector('.todo-task')).backgroundColor,surfaceBackground:getComputedStyle(document.querySelector('.todo-shell')).getPropertyValue('--background-primary').trim()}));
  assert.equal(metrics.documentWidth,size.width,'Horizontal overflow');assert.equal(metrics.listVisible,size.width>=760,'Adaptive list visibility');assert.ok(parseFloat(titleFont)>=16,'Task title must remain readable');
  findings.push({theme,size:size.name,titleFont,...metrics});await checkDateMenu('detail-date-menu');
  const description=page.getByRole('group',{name:'Description',exact:true});await description.locator('strong').waitFor();assert.equal(await description.locator('input[type=checkbox]:disabled').count(),2);
  await description.getByRole('link',{name:'Reference',exact:true}).click();assert.equal(await page.getByRole('textbox',{name:'Description',exact:true}).count(),0);assert.equal(await page.evaluate(()=>window.uiReview.opened().at(-1)),'Reference');
  await description.focus();await page.keyboard.press('Enter');const body=page.getByRole('textbox',{name:'Description',exact:true});await body.fill('Edited **body** with [[Reference]].\n\n- [ ] Kept in Markdown');await title.click();await description.locator('strong').waitFor();assert.equal(await page.getByRole('textbox',{name:'Description',exact:true}).count(),0);
  await title.fill('Retained after resize');const otherWidth=size.width>=760?390:1440;await page.setViewportSize({width:otherWidth,height:844});await page.waitForFunction(width=>document.querySelector('.todo-shell')?.dataset.layout===(width>=760?'wide':'compact'),otherWidth);assert.equal(await title.inputValue(),'Retained after resize');await page.setViewportSize({width:size.width,height:size.height});await page.waitForFunction(width=>document.querySelector('.todo-shell')?.dataset.layout===(width>=760?'wide':'compact'),size.width);
  const datePicker=await openDate(page);
  const due=datePicker.locator('button[data-date][tabindex="0"]');
  await due.waitFor();
  assert.equal(await due.evaluate(element=>getComputedStyle(element).outlineStyle),'none');
  assert.equal(await datePicker.locator('button[aria-current=date] .todo-calendar-day').evaluate(day=>getComputedStyle(day,'::before').borderTopStyle),'solid');
  await due.focus();
  await page.keyboard.press('ArrowLeft');
  const dateFocus=await due.evaluate(element=>({focusVisible:element===element.ownerDocument.activeElement&&getComputedStyle(element.querySelector('.todo-calendar-day'),'::before').borderTopStyle==='dashed',width:element.getBoundingClientRect().width,parentWidth:element.parentElement.getBoundingClientRect().width}));assert.ok(dateFocus.width<=dateFocus.parentWidth&&dateFocus.focusVisible,JSON.stringify(dateFocus));await screenshot('date-keyboard');await selectCalendarDay(datePicker,'2026-12-15');
  await page.evaluate(()=>window.uiReview.flush());await page.getByRole('button',{name:'Tasks',exact:true}).click();await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one')?.title==='Retained after resize');const saved=await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one'));assert.equal(saved.due,'2026-12-15');
  const back=page.getByRole('button',{name:'Tasks',exact:true});if(await back.count())await back.click();
  const longTitle='Read project notes and prepare a concise outline for the next review with the team';await page.getByRole('button',{name:longTitle,exact:true}).click();await page.getByRole('textbox',{name:'Task name',exact:true}).waitFor();await screenshot('long-title');
  const steps=await stepsChecks(page,{theme,size,artifactDir,engine});
  const keyboard=await keyboardChecks(page,{theme,size,artifactDir});
  const polish=await polishChecks(page,{theme,size,artifactDir});
  checks.push({theme,size:size.name,steps,keyboard,polish,quickAddCreateCancel:true,pickerRetainsDraft:true,renderedMarkdownAndCheckboxes:true,linkDoesNotEdit:true,descriptionEditBlur:true,resizeRetainsDraft:true,dateShortcutMenusFit:true,dateKeyboard:dateFocus,saveUpdatesStore:true});
  await context.close();
 }

 if(!focusSmart){
 const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});const page=await context.newPage();await page.route('**/*',route=>route.abort());page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<!doctype html><html><body class="theme-dark"><div id="root"></div></body></html>');await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});await page.addScriptTag({path:join(temporary,'fixture.js')});
 const originalRow=()=>page.getByRole('button',{name:'Plan a quiet weekend',exact:true}).first();
 const detail=()=>page.getByRole('form',{name:'Task details',exact:true});
 const reset=async()=>{await page.evaluate(()=>window.uiReview.restoreSession({details:{},selectedDetail:''}));await originalRow().waitFor();};
 await originalRow().waitFor();await page.getByRole('button',{name:'Add task',exact:true}).click();const quick=page.locator('form.todo-quick-add');const quickTitle=quick.getByRole('textbox',{name:'Task name',exact:true,includeHidden:true});await quickTitle.fill('Quick draft survives detail');await originalRow().click();await detail().waitFor();assert.equal(await quickTitle.inputValue(),'Quick draft survives detail');
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.querySelector('.todo-shell')?.dataset.layout==='compact');assert.equal(await quick.count(),1);assert.equal(await quickTitle.inputValue(),'Quick draft survives detail');
 await page.setViewportSize({width:1440,height:1000});await page.waitForFunction(()=>document.querySelector('.todo-shell')?.dataset.layout==='wide');assert.equal(await quickTitle.inputValue(),'Quick draft survives detail');await quick.getByRole('button',{name:'Cancel new task',exact:true}).click();await discardIfAsked(page);adversarial.quickAddRemainsMountedAcrossDetailAndResize=true;
 await detail().getByRole('button',{name:/^Due date(?: |$)/}).click();await page.getByRole('menu').waitFor();await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog',{name:'Date actions',exact:true}).count(),0);adversarial.dateActionsEscapeDismiss=true;
 await page.evaluate(()=>window.uiReview.holdSave());
 const title=detail().getByRole('textbox',{name:'Task name',exact:true});await title.fill('Conflicting synthetic title');const description=detail().getByRole('group',{name:'Description',exact:true});await description.focus();await page.keyboard.press('Enter');await detail().getByRole('textbox',{name:'Description',exact:true}).fill('Conflicting **body** retained');await title.click();await page.evaluate(()=>window.uiReview.externalChange());await page.evaluate(()=>window.uiReview.releaseSave());await page.evaluate(()=>window.uiReview.flush());await page.getByRole('alert').filter({hasText:'changed outside'}).waitFor();assert.equal(await title.inputValue(),'Conflicting synthetic title');assert.match(await description.textContent(),/Conflicting.*body.*retained/);assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').title),'Plan a quiet weekend');adversarial.externalConflictRetainsTitleAndBody=true;
 await page.evaluate(()=>window.uiReview.restoreInvalidDate());await detail().getByRole('textbox',{name:'Task name',exact:true}).waitFor();const invalidDate=detail().getByRole('button',{name:/^Due date(?: |$)/}).and(detail().locator('button[aria-invalid=true]'));await invalidDate.waitFor();assert.match(await invalidDate.textContent(),/Add date/);assert.equal(await invalidDate.getAttribute('aria-invalid'),'true');assert.equal(await page.evaluate(()=>Object.values(window.uiReview.session().details)[0].edit.due),'invalid-restored-date');adversarial.invalidRestoredDateDoesNotCrashOrDisappear=true;
 await reset();await originalRow().click();await page.evaluate(()=>window.uiReview.holdSave());await detail().getByRole('textbox',{name:'Task name',exact:true}).fill('Pending save title');await page.evaluate(()=>{void window.uiReview.flush();});await page.waitForFunction(()=>Object.keys(window.uiReview.editor().pending).length>0);await detail().getByRole('textbox',{name:'Task name',exact:true}).fill('Pending revised title');await page.getByRole('button',{name:'Go for a walk',exact:true}).click();await detail().getByRole('textbox',{name:'Task name',exact:true}).waitFor();assert.equal(await detail().getByRole('textbox',{name:'Task name',exact:true}).inputValue(),'Go for a walk');await page.evaluate(()=>window.uiReview.releaseSave());await page.evaluate(()=>window.uiReview.flush());assert.equal(await detail().getByRole('textbox',{name:'Task name',exact:true}).inputValue(),'Go for a walk');assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').title),'Pending revised title');adversarial.pendingWritesKeepLatestEditAndSelection=true;
 await page.evaluate(()=>window.uiReview.restoreSession({details:{},selectedDetail:''}));await page.getByRole('button',{name:'Pending revised title',exact:true}).waitFor();await page.evaluate(()=>window.uiReview.holdRead('one'));await page.getByRole('button',{name:'Pending revised title',exact:true}).click();const longTitle='Read project notes and prepare a concise outline for the next review with the team';await page.getByRole('button',{name:longTitle,exact:true}).click();await detail().getByRole('textbox',{name:'Task name',exact:true}).waitFor();assert.equal(await detail().getByRole('textbox',{name:'Task name',exact:true}).inputValue(),longTitle);await page.evaluate(()=>window.uiReview.releaseRead('one'));await page.evaluate(()=>new Promise(resolve=>window.requestAnimationFrame(()=>window.requestAnimationFrame(resolve))));assert.equal(await detail().getByRole('textbox',{name:'Task name',exact:true}).inputValue(),longTitle);adversarial.lateReadCannotReplaceNewSelection=true;
 await page.evaluate(()=>window.uiReview.restoreSession({details:{},selectedDetail:''}));await page.getByRole('button',{name:'Pending revised title',exact:true}).click();await page.evaluate(()=>window.uiReview.holdSave());await detail().getByRole('textbox',{name:'Task name',exact:true}).fill('Dirty title saved through checkbox');await page.getByRole('checkbox',{name:'Complete Pending revised title',exact:true}).click();await page.evaluate(()=>window.uiReview.releaseSave());await page.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').status==='done');assert.equal(await page.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='one').title),'Dirty title saved through checkbox');assert.equal(await page.getByRole('alert').count(),0);adversarial.rowCompletionFlushesDirtyDraft=true;
 adversarial.lifecycle=await lifecycleChecks(page);
 adversarial.feedback=await feedbackChecks(page,artifactDir);
 await context.close();
 }
 // Targeted smart-view acceptance uses actual components and the same host CSS.
 const smartContext=await browser.newContext({viewport:{width:1440,height:1000}});
 const smart=await smartContext.newPage();await smart.route('**/*',route=>route.abort());smart.on('pageerror',error=>errors.push(error.message));
 await smart.clock.install({time:new Date(2026,10,8,12)});
 await smart.setContent('<!doctype html><html><body class="theme-dark"><div id="root"></div></body></html>');await smart.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});await smart.addScriptTag({path:join(temporary,'fixture.js')});
 await smart.getByRole('heading',{name:'All tasks',exact:true}).waitFor();
 await smart.evaluate(()=>window.uiReview.replaceTasks([
  {id:'undated',title:'Undated inbox',path:'Undated.md',status:'open',lists:[],related:[]},
  {id:'late',title:'Overdue multi',path:'Late.md',status:'open',lists:['ToDo/Lists/Personal.md','ToDo/Lists/School.md'],related:[],due:'2026-11-07',important:true},
  {id:'now',title:'Scheduled today',path:'Now.md',status:'open',lists:[],related:[],due:'2026-11-08'},
  {id:'next',title:'Scheduled tomorrow',path:'Next.md',status:'open',lists:[],related:[],due:'2026-11-09',important:true},
  {id:'far',title:'Far future',path:'Far.md',status:'open',lists:[],related:[],due:'2030-01-02'},
  {id:'done',title:'Finished',path:'Done.md',status:'done',lists:[],related:[],due:'2026-11-08',important:true}
 ]));
 const go=async scope=>{await smart.evaluate(value=>window.uiReview.navigate(value),scope);await smart.getByRole('heading',{name:scope==='all'?'All tasks':scope[0].toUpperCase()+scope.slice(1),exact:true}).waitFor();};
 const rowTitles=()=>smart.locator('.todo-task-title').allTextContents();
 await go('today');assert.deepEqual(await rowTitles(),['Overdue multi','Scheduled today']);assert.deepEqual(await smart.locator('.todo-group-heading h2').allTextContents(),['Overdue1','Today1']);
 await go('upcoming');assert.equal(await smart.locator('.todo-task-group[aria-label]').count(),0);assert.equal(await smart.locator('.todo-group-heading h2[id]').count(),2);assert.deepEqual(await rowTitles(),['Scheduled tomorrow','Far future']);assert.equal(await smart.getByRole('button',{name:'Add task on 2030-01-02',exact:true}).count(),1);
 await smart.getByRole('button',{name:'Add task on 2030-01-02',exact:true}).click();assert.equal(await readDate(smart),'2030-01-02');await cancelQuick(smart);
 await go('inbox');assert.deepEqual(await rowTitles(),['Scheduled today','Scheduled tomorrow','Far future','Undated inbox']);
 await go('important');assert.deepEqual(await rowTitles(),['Overdue multi','Scheduled tomorrow']);
 const before=await smart.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='late'));
 const star=smart.getByRole('button',{name:'Important: Overdue multi',exact:true});await star.focus();await smart.keyboard.press('Space');await smart.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='late').important===false);
 assert.deepEqual(await rowTitles(),['Scheduled tomorrow']);
 assert.deepEqual(await smart.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='late')),{...before,important:false});
 await smart.getByRole('button',{name:'Undo',exact:true}).click();await star.waitFor();assert.equal(await star.getAttribute('aria-pressed'),'true');
 await smart.getByRole('button',{name:'Overdue multi',exact:true}).click();await smart.evaluate(()=>window.uiReview.holdSave());await smart.getByRole('textbox',{name:'Task name',exact:true}).fill('Renamed important task');await smart.locator('[data-task-id="late"] .todo-important').click();await smart.evaluate(()=>window.uiReview.releaseSave());await smart.evaluate(()=>window.uiReview.flush());assert.equal(await smart.getByRole('alert').count(),0);assert.equal(await smart.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='late').important),false);
 await smart.getByRole('button',{name:'Important task',exact:true}).click();await go('today');await smart.getByRole('button',{name:'Renamed important task',exact:true}).click();assert.equal(await smart.getByRole('button',{name:'Important task',exact:true}).getAttribute('aria-pressed'),'true');await smart.evaluate(()=>window.uiReview.flush());await smart.getByRole('button',{name:'Tasks',exact:true}).click();assert.equal(await smart.locator('.todo-draft-access').count(),0);
 await go('today');await smart.getByRole('button',{name:'Add task',exact:true}).click();assert.equal(await readDate(smart),'2026-11-08');await smart.getByRole('textbox',{name:'Task name',exact:true}).fill('Context draft stays');await go('upcoming');assert.equal(await smart.getByRole('textbox',{name:'Task name',exact:true}).inputValue(),'Context draft stays');assert.equal(await readDate(smart),'2026-11-08');await cancelQuick(smart);
 await smart.getByRole('button',{name:'Add task',exact:true}).click();assert.equal(await readDate(smart),'2026-11-09');await cancelQuick(smart);
 await go('important');await smart.getByRole('button',{name:'Add task',exact:true}).click();assert.equal(await smart.getByRole('button',{name:'Important new task',exact:true}).getAttribute('aria-pressed'),'true');await smart.getByRole('textbox',{name:'Task name',exact:true}).fill('Created important');await smart.getByRole('button',{name:'Add',exact:true}).click();await smart.getByRole('button',{name:'Created important',exact:true}).waitFor();
 await smart.getByRole('checkbox',{name:'Complete Created important',exact:true}).click();await go('done');await smart.getByRole('checkbox',{name:'Restore Created important',exact:true}).click();await go('important');await smart.getByRole('button',{name:'Created important',exact:true}).waitFor();assert.equal(await smart.evaluate(()=>window.uiReview.snapshot().tasks.length),7);
 await go('today');await smart.clock.setSystemTime(new Date(2026,10,9,0,1));await smart.clock.runFor(30_000);await smart.getByRole('button',{name:'Scheduled tomorrow',exact:true}).waitFor();assert.deepEqual(await rowTitles(),['Renamed important task','Scheduled today','Scheduled tomorrow']);
 for(const theme of ['dark','light']){await smart.evaluate(theme=>document.body.className='theme-'+theme+' is-mobile is-phone is-ios',theme);await smart.setViewportSize({width:320,height:844});await go('all');const dimensions=await smart.locator('.todo-important').evaluateAll(elements=>elements.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));assert.ok(dimensions.every(box=>box.width>=44&&box.height>=44));assert.equal(await smart.evaluate(()=>document.documentElement.scrollWidth),320);await smart.screenshot({path:join(artifactDir,'smart-views-'+theme+'-320.png'),fullPage:true});}
 adversarial.smartViews={grouping:true,inbox:true,importantKeyboardAndUndo:true,importantOnlyAttribute:true,ownDraftMetadataWithoutWarning:true,autosaveAcrossNavigation:true,quickAddContextAndPreservation:true,completionRestoreSameTask:true,midnightRefresh:true,mobileTargetsAndNoOverflow:true};
 await smart.setViewportSize({width:1440,height:1000});
 await smart.evaluate(()=>{document.body.className='theme-dark';window.uiReview.navigate('note:Topic.md');window.uiReview.patchTask('far',{related:['Topic.md']});});
 await smart.getByRole('heading',{name:'Tasks for Topic'}).waitFor();
 await smart.getByRole('button',{name:'Far future',exact:true}).waitFor();
 assert.deepEqual(await rowTitles(),['Far future']);
 await smart.getByRole('button',{name:'Add task',exact:true}).click();
 await smart.getByRole('textbox',{name:'Task name',exact:true}).fill('Created in a note');
 await smart.getByRole('button',{name:'Add',exact:true}).click();
 await smart.getByRole('button',{name:'Created in a note',exact:true}).waitFor();
 assert.deepEqual(await smart.evaluate(()=>window.uiReview.snapshot().tasks.find(task=>task.title==='Created in a note').related),['Topic.md']);
 await go('today');
 await smart.getByRole('button',{name:'Display options',exact:true}).click();
 await smart.getByRole('menuitemcheckbox',{name:'Calendar',exact:true}).click();
 await smart.locator('.todo-planner-grid').waitFor();
 await smart.getByRole('button',{name:'Reschedule tasks',exact:true}).click();
 assert.equal(await smart.locator('.todo-planner-grid').count(),0);
 await smart.getByRole('checkbox',{name:'Select Scheduled today',exact:true}).check();
 await smart.getByRole('checkbox',{name:'Select Scheduled tomorrow',exact:true}).check();
 await smart.getByRole('button',{name:'Move to…',exact:true}).click();
 await smart.getByRole('menuitem',{name:'Tomorrow',exact:true}).click();
 await smart.waitForFunction(()=>window.uiReview.snapshot().tasks.filter(task=>['now','next'].includes(task.id)).every(task=>task.due==='2026-11-10'));
 await go('all');
 const preferenceLeaf=await smart.evaluate(()=>window.uiReview.newNativeLeaf({scope:'all'}));
 const leaf=smart.locator('#'+preferenceLeaf);
 await leaf.getByRole('button',{name:'Display options',exact:true}).click();
 await smart.getByRole('menuitemcheckbox',{name:'Calendar',exact:true}).click();
 await leaf.locator('.todo-planner-grid').waitFor();
 await leaf.getByRole('button',{name:/^Show month,/}).click();
 await smart.evaluate(id=>window.uiReview.closeNativeLeaf(id),preferenceLeaf);
 const reopened=await smart.evaluate(()=>window.uiReview.newNativeLeaf({scope:'all'}));
 const calendar=smart.locator('#'+reopened);
 await calendar.evaluate(el=>el.classList.add('fixture-wide'));
 await calendar.getByRole('button',{name:/^Show week,/}).waitFor();
 const target=calendar.locator('[data-date="2026-11-12"]').locator('..');
 await calendar.locator('.todo-planner-task').filter({hasText:'Scheduled today'}).dragTo(target);
 await smart.waitForFunction(()=>window.uiReview.snapshot().tasks.find(task=>task.id==='now').due==='2026-11-12');
 await smart.evaluate(id=>window.uiReview.closeNativeLeaf(id),reopened);
 adversarial.contextAndScheduling={relatedScope:true,relatedQuickAdd:true,batchMove:true,persistenceAcrossReopen:true,calendarDrag:true};
 await smart.getByRole('button',{name:'Scheduled today',exact:true}).click();
 assert.equal(await smart.getByRole('button',{name:/Remind me|Add time/}).count(),0);
 await smart.getByRole('button',{name:'Add task',exact:true}).click();
 const input=smart.locator('.todo-quick-add').getByRole('textbox',{name:'Task name',exact:true});
 for (const [title,due] of [['Call QA next Friday','2026-11-20'],['Poslat QA zítra','2026-11-10']]) {
  await input.fill(title);
  await smart.getByRole('button',{name:/^Use /}).click();
  assert.equal(await input.inputValue(),title.slice(0,title.lastIndexOf(' QA')+3));
  await smart.getByRole('button',{name:'Add',exact:true}).click();
  await smart.waitForFunction(([name,due])=>window.uiReview.snapshot().tasks.some(task=>task.title===name && task.due===due),[title.slice(0,title.lastIndexOf(' QA')+3),due]);
  await smart.getByRole('button',{name:'Add task',exact:true}).click();
 }
 await input.fill('Leave tomorrow at 9');
 assert.equal(await smart.getByRole('button',{name:/^Use /}).count(),0);
 await smart.getByRole('button',{name:'Add',exact:true}).click();
 await smart.waitForFunction(()=>window.uiReview.snapshot().tasks.some(task=>task.title==='Leave tomorrow at 9' && !task.due));
 adversarial.quickCapture={english:true,czech:true,literalTime:true};
 await smartContext.close();
 }
 if (!focusSettings && !focusReschedule && !focusConsistency) for (const compact of [false,true]) {
  const context=await browser.newContext({viewport:{width:compact?320:1440,height:900},hasTouch:compact,isMobile:compact});
  const page=await context.newPage();
  await page.route('**/*',route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="'+(compact?'theme-dark is-mobile is-phone is-ios':'theme-light')+'"><div id="root"></div></body></html>');
  await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});
  await page.addScriptTag({path:join(temporary,'fixture.js')});
  adversarial[compact?'embeddedCompact':'embeddedDesktop']=await embeddedChecks(page,artifactDir,compact);
  await page.setViewportSize({width:compact?360:960,height:compact?660:760});
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="'+(compact?'theme-dark is-mobile is-phone is-ios':'theme-light')+'"><div id="root"></div></body></html>');
  await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});
  await page.addScriptTag({path:join(temporary,'fixture.js')});
  await embeddedShowcase(page,artifactDir,compact);
  await context.close();
 }
 if (!focusSettings && !focusEmbedded && !focusConsistency) for (const compact of [false,true]) {
  const context=await browser.newContext({viewport:{width:compact?320:1100,height:800},hasTouch:compact,isMobile:compact});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date(2026, 10, 9, 12));
  await page.route('**/*',route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="'+(compact?'theme-dark is-mobile is-phone is-ios':'theme-light')+'"><div id="root"></div></body></html>');
  await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});
  await page.addScriptTag({path:join(temporary,'fixture.js')});
  try {
   adversarial[compact?'rescheduleCompact':'rescheduleDesktop']=await rescheduleChecks(page,artifactDir,compact);
  } catch (error) {
   await page.screenshot({path:join(artifactDir,compact?'reschedule-mobile-failure.png':'reschedule-desktop-failure.png'),fullPage:true});
   throw error;
  }
  await context.close();
 }
 if (!focusSettings && !focusEmbedded && !focusReschedule) for (const size of [
  {name:'wide-dark',width:1100,theme:'dark',touch:false},
  {name:'split-light',width:380,theme:'light',touch:false},
  {name:'phone-dark',width:320,theme:'dark',touch:true},
 ]) {
  const context=await browser.newContext({viewport:{width:size.width,height:850},hasTouch:size.touch,isMobile:size.touch});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date(2026,10,8,12));
  await page.route('**/*',route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="theme-'+size.theme+(size.touch?' is-mobile is-phone is-ios':'')+'"><div id="root"></div></body></html>');
  await page.addStyleTag({content:hostCss+'\n'+pluginCss+'\n'+fixtureCss});
  await page.addScriptTag({path:join(temporary,'fixture.js')});
  try { adversarial[size.name+'-consistency']=await consistencyChecks(page,artifactDir,size); }
  catch (error) { await page.screenshot({path:join(artifactDir,size.name+'-consistency-failure.png')}); throw error; }
  await context.close();
 }
}catch(error){errors.push(error.stack||error.message);}finally{await browser.close();}
await writeFile(join(artifactDir,'results.json'),JSON.stringify({runAt:new Date().toISOString(),simulation:true,engine,host:'Obsidian '+hostVersion+' CSS only; host APIs mocked; no native windows launched',findings,checks,adversarial,errors},null,2));
process.stdout.write(JSON.stringify({artifactDir,findings,checks,adversarial,errors})+'\n');if(errors.length)process.exitCode=1;
