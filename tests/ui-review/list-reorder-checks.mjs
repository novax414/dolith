import assert from 'node:assert/strict';

export async function listReorderChecks(page, touch) {
 const container = '#fixture-native-navigation .todo-navigation-custom > .todo-navigation-lists';
 const rows = page.locator(container).locator(':scope > [data-list-reorder]');
 const order = () => rows.evaluateAll(elements => elements.map(element => element.dataset.orderKey));
 const original = await order();
 assert.ok(original.length >= 4);
 const preview = page.locator('.todo-list-drag-preview');
 const startBox = await rows.nth(0).boundingBox();
 const destination = await rows.nth(2).boundingBox();
 const x = Math.round(startBox.x + 30);
 const y = Math.round(startBox.y + startBox.height / 2);
 const dropY = Math.round(destination.y + destination.height * .8);
 const cdp = touch && page.context().browser()?.browserType().name() === 'chromium'
  ? await page.context().newCDPSession(page) : undefined;
 const sendTouch = async (type, y) => {
  if (cdp) {
   await cdp.send('Input.dispatchTouchEvent', {type,touchPoints:y===undefined ? [] : [{x,y,id:0}]});
   return;
  }
  await page.evaluate(({selector,type,x,y})=>{
   const target=document.querySelector(selector)?.firstElementChild?.firstElementChild;
   const point={identifier:0,target,clientX:x,clientY:y??0};
   const end=type==='touchEnd'||type==='touchCancel';
   const event=new TouchEvent(type.toLowerCase(),{bubbles:true,cancelable:true});
   Object.defineProperties(event,{changedTouches:{value:[point]},touches:{value:end?[]:[point]}});
   target.dispatchEvent(event);
  }, {selector:container,type,x,y:y??dropY});
 };
 try {
  if (touch) {
   await sendTouch('touchStart',y);
   await rows.nth(0).locator('xpath=self::*[@data-pickup="true"]').waitFor();
   await sendTouch('touchMove',y+12);
   await sendTouch('touchMove',dropY);
  } else {
   await page.mouse.move(x,y);
   await page.mouse.down();
   await page.mouse.move(x,dropY,{steps:6});
  }
  await preview.waitFor();
  await rows.nth(2).locator('xpath=self::*[@data-drop="after"]').waitFor();
  const lifted=await preview.boundingBox();
  assert.ok(Math.abs(lifted.width-startBox.width)<1 && Math.abs(lifted.height-startBox.height)<1);
  assert.ok(Math.abs(lifted.y+(y-startBox.y)-dropY)<2,'Pickup point stays under the pointer');
  assert.equal(await rows.nth(0).evaluate(el=>getComputedStyle(el).opacity),'0');
  if(touch)await sendTouch('touchEnd');
  else await page.mouse.up();
  await preview.waitFor({state:'detached'});
  const moved = [original[1],original[2],original[0],...original.slice(3)];
  assert.deepEqual(await order(),moved);
  assert.equal(await page.getByRole('menu').count(),0);
  if (touch && cdp) {
   await sendTouch('touchStart',y);
   await rows.nth(0).locator('xpath=self::*[@data-pickup="true"]').waitFor();
   await sendTouch('touchMove',y+30);
   await sendTouch('touchMove',dropY);
   await preview.waitFor();
   await sendTouch('touchCancel');
   await preview.waitFor({state:'detached'});
   assert.deepEqual(await order(),moved);

   await sendTouch('touchStart',y);
   await rows.nth(0).locator('xpath=self::*[@data-pickup="true"]').waitFor();
   await sendTouch('touchEnd');
   await page.getByRole('menuitem',{name:'Move down',exact:true}).waitFor();
   await page.keyboard.press('Escape');
   assert.deepEqual(await order(),moved);
   await sendTouch('touchStart',y);
   await sendTouch('touchMove',y-45);
   await sendTouch('touchEnd');
   assert.equal(await preview.count(),0);
   assert.equal(await page.getByRole('menu').count(),0);
   assert.deepEqual(await order(),moved);
  }
  await page.evaluate(()=>window.uiReview.closeNavigation());
  await page.evaluate(()=>window.uiReview.openNavigation());
  await rows.nth(0).waitFor();
  assert.deepEqual(await order(),moved);
 } finally { await cdp?.detach(); }
}
