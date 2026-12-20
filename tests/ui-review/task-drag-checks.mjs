import assert from 'node:assert/strict';

const lifted = page => page.locator('.todo-task-drag-preview');
const pickup = row => row.locator('xpath=self::*[@data-pickup="true"]');

async function position(locator) {
 const box = await locator.boundingBox();
 assert.ok(box);
 return {x:Math.round(box.x + Math.min(65, box.width / 2)), y:Math.round(box.y + box.height / 2)};
}

export async function boardDragChecks(page, touch) {
 const board = page.locator('.todo-board');
 const source = board.locator('[data-status=open] .todo-board-card').first();
 const taskId = await source.locator('.todo-task').getAttribute('data-task-id');
 const target = board.locator('[data-status=in-progress]');
 // Column creation may have scrolled the source out of the viewport.
 await source.scrollIntoViewIfNeeded();
 const start = await position(source);
 const menu = page.getByRole('menuitem', {name:'Choose lists…',exact:true});
 const moved = target.locator('[data-task-id="' + taskId + '"]');
 const client = touch && page.context().browser()?.browserType().name() === 'chromium'
  ? await page.context().newCDPSession(page) : undefined;
 if (touch && !client) return;
 const send = (type, point) => client.send('Input.dispatchTouchEvent',{type,touchPoints:point ? [{...point,id:0}] : []});
 try {
  if (touch) {
   await send('touchStart',start);
   await pickup(source).waitFor();
   assert.deepEqual(await source.locator('.todo-task').evaluate(el=>{
    const {outlineStyle,opacity}=getComputedStyle(el);
    return {outlineStyle,opacity};
   }),{outlineStyle:'none',opacity:'0.78'});
   assert.equal(await menu.count(),0);
   await send('touchEnd');
  } else {
   await source.locator('.todo-task-content').click({button:'right'});
  }
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});

  const box = await target.boundingBox();
  const aim = {x:Math.min(Math.round(box.x+35),page.viewportSize().width-17),y:Math.round(box.y+45)};
  if (touch) {
   await send('touchStart',start);
   await pickup(source).waitFor();
   await send('touchMove',{x:start.x+24,y:start.y});
   const bounds = await board.boundingBox();
   const edge = {x:Math.min(Math.round(bounds.x+bounds.width-8),page.viewportSize().width-8),y:aim.y};
   await send('touchMove',edge);
   await lifted(page).waitFor();
   await page.waitForFunction(()=>document.querySelector('.todo-board').scrollLeft > 15);
   await target.locator('xpath=self::*[@data-drop-target="true"]').waitFor();
   await send('touchEnd');
  } else if (box.x < page.viewportSize().width-30) {
   await page.mouse.move(start.x,start.y);
   await page.mouse.down();
   await page.mouse.move(aim.x,aim.y,{steps:8});
   await lifted(page).waitFor();
   await target.locator('xpath=self::*[@data-drop-target="true"]').waitFor();
   await page.mouse.up();
  } else return;
  await moved.waitFor();
  await lifted(page).waitFor({state:'detached'});
  assert.equal(await menu.count(),0);
  await page.evaluate(id=>window.uiReview.patchTask(id,{status:'open'}),taskId);
  await target.locator('[data-task-id="' + taskId + '"]').waitFor({state:'detached'});
  await selectManualOrder(page);
  const column = board.locator('[data-status=open]');
  const cards = column.locator('.todo-board-card');
  const order = () => cards.evaluateAll(items=>items.map(item=>item.dataset.cardPath));
  const original = await order();
  assert.ok(original.length > 1);
  await board.evaluate(el=>{el.scrollLeft=0;});
  await source.scrollIntoViewIfNeeded();

  const cardLayout = card => card.evaluate(element => {
   const bounds = element.getBoundingClientRect();
   const geometry = rect => [rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height]
    .map(value => Math.round(value * 10) / 10);
   return [
    geometry(bounds),
    ...[...element.querySelectorAll('.todo-check, .todo-task-content, .todo-task-title, .todo-task-meta, .todo-task-meta > span, .todo-important')]
     .map(child => geometry(child.getBoundingClientRect())),
   ];
  });
  const dragTo = async (card, targetPoint, marker, side, expected) => {
   const layout = await cardLayout(card.locator('.todo-task'));
   const from = await position(card);
   if (touch) {
    await send('touchStart',from);
    await pickup(card).waitFor();
    await send('touchMove',{x:from.x,y:from.y+18});
    await send('touchMove',targetPoint);
   } else {
    await page.mouse.move(from.x,from.y);
    await page.mouse.down();
    await page.mouse.move(targetPoint.x,targetPoint.y,{steps:8});
   }
   await lifted(page).waitFor();
   assert.deepEqual(await cardLayout(lifted(page).locator('.todo-task')),layout,'Board drag preview retains the layout of the card');
   await marker.locator('xpath=self::*[@data-drop="'+side+'"]').waitFor();
   if (touch) await send('touchEnd');
   else await page.mouse.up();
   await lifted(page).waitFor({state:'detached'});
   assert.deepEqual(await order(),expected);
  };

  const last = await position(cards.last());
  const boardBox = await board.boundingBox();
  await dragTo(cards.first(), {x:last.x,y:Math.ceil(boardBox.y+boardBox.height+24)},
   cards.last(), 'after', [...original.slice(1),original[0]]);
  const heading = await position(column.locator('h2'));
  await dragTo(cards.last(), heading, cards.first(), 'before', original);
  const second = await position(cards.nth(1));
  await dragTo(cards.first(), {...second,y:second.y+8}, cards.nth(1), 'after', [original[1],original[0],...original.slice(2)]);
  assert.equal(await menu.count(),0);
 } finally { await client?.detach(); }
}

async function selectManualOrder(page) {
 const compact = page.getByRole('button',{name:'Task view options',exact:true});
 if (await compact.isVisible()) {
  await compact.click();
  await page.getByRole('menuitem',{name:/^Sort · /}).click();
 } else {
  await page.getByRole('button',{name:/^Sort:/}).click();
 }
 await page.getByRole('menuitemcheckbox',{name:'Manual order',exact:true}).click();
}

export async function listTaskTouchChecks(page) {
 if (page.context().browser()?.browserType().name() !== 'chromium') return;
 await selectManualOrder(page);
 const rows=page.locator('.todo-manual-row');
 const row=rows.first();
 const taskOrder=()=>rows.evaluateAll(items=>items.map(item=>item.dataset.orderKey));
 await row.waitFor();
 const original=await taskOrder();
 assert.ok(original.length>1);
 const start=await position(row);
 const next=await position(rows.nth(1));
 const client=await page.context().newCDPSession(page);
 const send=(type,point)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:point ? [{...point,id:0}] : []});
 try {
  await send('touchStart',start);
  await pickup(row).waitFor();
  assert.deepEqual(await row.locator('.todo-task').evaluate(el=>{
   const {outlineStyle,opacity}=getComputedStyle(el);
   return {outlineStyle,opacity};
  }),{outlineStyle:'none',opacity:'0.78'});
  assert.equal(await page.getByRole('menu').count(),0);
  await send('touchEnd');
  const menu=page.getByRole('menuitem',{name:'Choose lists…',exact:true});
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.deepEqual(await taskOrder(),original);

  await row.locator('.todo-task').evaluate(el=>el.classList.add('is-selected'));
  await send('touchStart',start);
  await pickup(row).waitFor();
  await send('touchMove',{x:start.x,y:start.y+24});
  await send('touchMove',{x:start.x,y:next.y+8});
  await lifted(page).waitFor();
  assert.equal(await lifted(page).locator('.todo-task.is-selected').count(),0);
  assert.equal(await row.locator('.todo-task.is-selected').count(),1);
  await rows.nth(1).locator('xpath=self::*[@data-drop="after"]').waitFor();
  await send('touchCancel');
  await lifted(page).waitFor({state:'detached'});
  await row.locator('.todo-task').evaluate(el=>el.classList.remove('is-selected'));
  assert.deepEqual(await taskOrder(),original);
  assert.equal(await page.getByRole('menu').count(),0);

  await send('touchStart',start);
  await send('touchMove',{x:start.x,y:start.y+50});
  await send('touchEnd');
  assert.equal(await lifted(page).count(),0);
  assert.equal(await page.getByRole('menu').count(),0);
  assert.deepEqual(await taskOrder(),original);

  // The quick swipe can scroll the view. Remeasure the rows for the next gesture.
  await row.scrollIntoViewIfNeeded();
  const newStart=await position(row);
  const newNext=await position(rows.nth(1));
  await send('touchStart',newStart);
  await pickup(row).waitFor();
  await send('touchMove',{x:newStart.x,y:newStart.y+24});
  await send('touchMove',{x:newStart.x,y:newNext.y+8});
  await rows.nth(1).locator('xpath=self::*[@data-drop="after"]').waitFor();
  await send('touchEnd');
  await lifted(page).waitFor({state:'detached'});
  assert.deepEqual(await taskOrder(),[original[1],original[0],...original.slice(2)]);
  assert.equal(await page.getByRole('menu').count(),0);
 } finally { await client.detach(); }
}
