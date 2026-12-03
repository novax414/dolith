export const LONG_PRESS_MS = 450;
export const TASK_HOLD_MS = 350;

interface Clock {
 now(): number;
 set(callback: () => void, delay: number): number;
 clear(timer: number): void;
}

export class TouchMenuSequence {
 private touch?: { id: number; x: number; y: number; opened: boolean };
 private timer?: number;
 private ignoreClickUntil = 0;
 private readonly clock: Clock;

 constructor(clock: Clock) { this.clock = clock; }

 start(id: number, x: number, y: number, open: () => boolean, delay = LONG_PRESS_MS): void {
  this.cancel();
  this.ignoreClickUntil = 0;
  const touch = { id, x, y, opened: false };
  this.touch = touch;
  this.timer = this.clock.set(() => {
   this.timer = undefined;
   if (this.touch === touch) touch.opened = open();
  }, delay);
 }

 move(id: number, x: number, y: number): void {
  const touch = this.touch;
  if (touch?.id === id && !touch.opened && Math.hypot(x - touch.x, y - touch.y) > 10) this.cancel();
 }

 get openingTouchActive(): boolean { return this.touch?.opened ?? false; }
 get ignoreContextMenu(): boolean { return !!this.touch || this.clock.now() < this.ignoreClickUntil; }

 finish(id: number): boolean {
  if (this.touch?.id !== id) return false;
  const opened = this.touch.opened;
  this.cancel();
  if (opened) this.ignoreClickUntil = this.clock.now() + 500;
  return opened;
 }

 suppressClick(): boolean { return this.openingTouchActive || this.clock.now() < this.ignoreClickUntil; }

 cancel(): void {
  this.touch = undefined;
  if (this.timer !== undefined) this.clock.clear(this.timer);
  this.timer = undefined;
 }

 reset(): void {
  this.cancel();
  this.ignoreClickUntil = 0;
 }
}
