import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchLocalDay } from '../src/ui/watchLocalDay.ts';

void test('reconciles an already rendered day on subscribe and refreshes on resume', t => {
 t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 13, 0, 1) });
 const doc = new EventTarget();
 const host = Object.assign(new EventTarget(), {
  document: doc,
  setInterval: () => 1,
  clearInterval: () => {},
 }) as unknown as Window;
 let displayed = '2026-12-12';
 const stop = watchLocalDay(host, day => { displayed = day; }, { emitInitial: true });
 try {
  assert.equal(displayed, '2026-12-13');
  t.mock.timers.setTime(+new Date(2026, 11, 14, 8));
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(displayed, '2026-12-14');
 } finally { stop(); }
 t.mock.timers.setTime(+new Date(2026, 11, 15, 8));
 host.dispatchEvent(new Event('focus'));
 assert.equal(displayed, '2026-12-14');
});
