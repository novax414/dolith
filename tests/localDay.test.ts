import { it } from 'node:test';
import assert from 'node:assert/strict';
import { watchLocalDay } from '../src/ui/watchLocalDay.ts';
void it('refreshes once per local date change on timer or resume and removes all listeners', context => {
 context.mock.timers.enable({ apis: ['Date'], now: new Date(2026,10,8,23,59).valueOf() });
 let tick=()=>{};let cleared=false;
 const events=new Map<string,()=>void>();const docEvents=new Map<string,()=>void>();
 const win={setInterval:(fn:()=>void)=>{tick=fn;return 1;},clearInterval:()=>{cleared=true;},addEventListener:(name:string,fn:()=>void)=>events.set(name,fn),removeEventListener:(name:string)=>events.delete(name),document:{addEventListener:(name:string,fn:()=>void)=>docEvents.set(name,fn),removeEventListener:(name:string)=>docEvents.delete(name)}};
 const days:string[]=[];
 // A minimal timer/event host exercises the helper without launching a browser.
 const stop=watchLocalDay(win as unknown as Window,day=>days.push(day));
 tick();assert.deepEqual(days,[]);context.mock.timers.setTime(new Date(2026,10,9,0,0).valueOf());tick();tick();assert.deepEqual(days,['2026-11-09']);
 context.mock.timers.setTime(new Date(2026,10,11,8).valueOf());docEvents.get('visibilitychange')!();events.get('focus')!();assert.deepEqual(days,['2026-11-09','2026-11-11']);
 stop();assert.equal(cleared,true);assert.equal(events.size,0);assert.equal(docEvents.size,0);
});
