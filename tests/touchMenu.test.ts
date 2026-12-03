import { it } from 'node:test';
import assert from 'node:assert/strict';
import { LONG_PRESS_MS, TouchMenuSequence } from '../src/ui/TouchMenuSequence.ts';

function fixture() {
 let now = 100;
 let opened = 0;
 const timers = new Map<number, () => void>();
 const sequence = new TouchMenuSequence({
  now: () => now,
  set: (callback, delay) => { const when = now + delay; timers.set(when, callback); return when; },
  clear: timer => { timers.delete(timer); },
 });
 return {
  sequence, opened: () => opened,
  start: () => sequence.start(1, 0, 0, () => { opened++; return true; }),
  advance: (ms: number) => {
   now += ms;
   for (const [when, callback] of timers) if (when <= now) { timers.delete(when); callback(); }
  },
 };
}

void it('opens during the hold and suppresses the opening release and compatibility events', () => {
 const f = fixture();
 f.start();
 f.advance(LONG_PRESS_MS - 1);
 assert.equal(f.opened(), 0);
 f.advance(1);
 assert.equal(f.opened(), 1);
 assert.equal(f.sequence.openingTouchActive, true);
 assert.equal(f.sequence.finish(2), false);
 assert.equal(f.sequence.finish(1), true);
 assert.equal(f.sequence.suppressClick(), true);
 f.advance(500);
 assert.equal(f.sequence.suppressClick(), false);
 assert.equal(f.opened(), 1);
});

void it('short taps, scrolling, and cancellation never show a menu; the next touch is independent', () => {
 for (const stop of [
  (s: TouchMenuSequence) => s.finish(1),
  (s: TouchMenuSequence) => s.move(1, 0, 11),
  (s: TouchMenuSequence) => s.reset(),
 ]) {
  const f = fixture();
  f.start();
  stop(f.sequence);
  f.advance(LONG_PRESS_MS);
  assert.equal(f.opened(), 0);
  assert.equal(f.sequence.suppressClick(), false);
 }
 const f = fixture();
 f.start();
 f.advance(LONG_PRESS_MS);
 f.sequence.finish(1);
 f.start();
 assert.equal(f.sequence.finish(1), false);
 assert.equal(f.sequence.suppressClick(), false);
});
