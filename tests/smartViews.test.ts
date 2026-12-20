import { nextOccurrence, readRepeat } from '../src/domain/recurrence.ts';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasks, localDate, nextDate, readTask, selectTasks, taskDefaults, smartViewCounts, SMART_VIEWS } from '../src/domain/task.ts';
import type { Task } from '../src/domain/task';
const today = '2026-11-08';
const task = (id: string, patch: Partial<Task> = {}): Task => ({ path: id+'.md', id, title: id, status: 'open', lists: [], related: [], ...patch });
const tasks = [task('undated'), task('old',{due:'2026-11-01'}), task('today',{due:today}), task('tomorrow',{due:'2026-11-09'}), task('far',{due:'2030-02-28',important:true}), task('multi',{due:today,important:true,lists:['A.md','B.md']}), task('archived',{due:today,lists:['Archived.md']}), task('missing',{lists:['[[Missing]]']}), task('done',{status:'done',due:today,important:true})];
const ids = (scope: string) => selectTasks(tasks,scope,undefined,today).map(task=>task.id);
void it('selects active smart views once, retaining archived/unresolved membership semantics', () => {
 assert.deepEqual(ids('inbox'),['old','today','tomorrow','far','undated']);
 assert.deepEqual(ids('today'),['old','archived','multi','today']);
 assert.deepEqual(ids('upcoming'),['tomorrow','far']);
 assert.deepEqual(ids('important'),['multi','far']);
 assert.equal(ids('all').length,8); assert.deepEqual(ids('done'),['done']);
 const before=JSON.stringify(tasks); for(const scope of ['inbox','today','upcoming','important','all','done']) ids(scope); assert.equal(JSON.stringify(tasks),before);
});
void it('groups Today and every future calendar date without a fixed horizon or empty days', () => {
 assert.deepEqual(groupTasks(selectTasks(tasks,'today',undefined,today),'today',today).map(group=>[group.key,group.tasks.length]),[['Overdue',1],['Today',3]]);
 assert.deepEqual(groupTasks(selectTasks(tasks,'upcoming',undefined,today),'upcoming',today).map(group=>[group.date,group.tasks.length]),[['2026-11-09',1],['2030-02-28',1]]);
 assert.deepEqual(groupTasks([],'today',today),[]);
});
void it('reclassifies across midnight without changing stored dates', () => {
 const due=task('boundary',{due:'2026-12-31'}); assert.equal(selectTasks([due],'upcoming',undefined,'2026-12-30').length,1);
 assert.equal(selectTasks([due],'today',undefined,'2026-12-31').length,1);
 assert.equal(groupTasks(selectTasks([due],'today',undefined,'2027-01-01'),'today','2027-01-01')[0]!.key,'Overdue');
 assert.equal(due.due,'2026-12-31');
});
void it('derives editable creation context without inventing Lists', () => {
 assert.deepEqual(taskDefaults('today',today),{due:today,important:false,lists:[]});
 assert.equal(taskDefaults('upcoming',today).due,'2026-11-09');
 assert.equal(taskDefaults('upcoming',today,'2030-01-01').due,'2030-01-01');
 assert.deepEqual(taskDefaults('Lists/A.md',today,'2030-01-01'),{due:'2030-01-01',important:false,lists:['Lists/A.md']});
 assert.equal(taskDefaults('today',today,null).due,undefined);
 assert.equal(taskDefaults('recurring',today,'2030-01-01').repeatRule?.anchor,'2030-01-01');
 assert.deepEqual(taskDefaults('important',today),{due:undefined,important:true,lists:[]});
 assert.deepEqual(taskDefaults('inbox',today).lists,[]);assert.deepEqual(taskDefaults('Lists/A.md',today).lists,['Lists/A.md']);
});
void it('accepts old notes with no Important and rejects ambiguous foreign values', () => {
 const data={type:'todo-task',id:'one',title:'One',status:'open'};
 assert.equal(readTask('one.md',data).important,false);assert.equal(readTask('one.md',{...data,important:true}).important,true);
 for(const important of [null,'true',1,[],{}]) assert.throws(()=>readTask('one.md',{...data,important}));
});
void it('uses local calendar arithmetic at leap, year and DST boundaries', () => {
 for(const [before,after] of [['2024-02-28','2024-02-29'],['2024-02-29','2024-03-01'],['2026-12-31','2027-01-01'],['2026-03-28','2026-03-29'],['2026-03-29','2026-03-30'],['2026-10-25','2026-10-26']]) assert.equal(nextDate(before!),after);
 assert.equal(localDate(new Date(2026,10,8,0,1)),'2026-11-08');
});

void it('sidebar counts match every view, including after completion, membership/date changes and midnight', () => {
 for(const day of ['2026-11-08','2026-11-09','2027-01-01']){
  for(const source of [tasks,tasks.map(task=>({...task,status:'done' as const})),tasks.map(task=>({...task,lists:[],important:false,due:undefined}))]){
   const counts=smartViewCounts(source,day);for(const scope of SMART_VIEWS)assert.equal(counts[scope],selectTasks(source,scope,undefined,day).length);
  }
 }
});
void it('handles 5000 tasks with many memberships without duplicating tasks or days', () => {
 const source=Array.from({length:5000},(_,index)=>task(String(index),{due:index%2?'2030-01-02':today,lists:['A.md','B.md'],important:index%3===0}));
 const counts=smartViewCounts(source,today);assert.equal(counts.all,5000);assert.equal(counts.inbox,0);assert.equal(counts.today,2500);assert.equal(counts.upcoming,2500);
 assert.equal(groupTasks(selectTasks(source,'upcoming',undefined,today),'upcoming',today).length,1);
 assert.equal(new Set(selectTasks(source,'all').map(task=>task.id)).size,5000);
});

void it('My Day rolls over without moving deadlines or carrying completed work', () => {
 const planned = task('plan',{todoPlanned:today,due:'2030-01-02'});
 const source = [...tasks,planned,task('finished',{todoPlanned:today,status:'done'})];
 assert.deepEqual(selectTasks(source,'my-day',undefined,today),[planned]);
 assert.equal(selectTasks(source,'my-day',undefined,nextDate(today)).length,0);
 assert.equal(smartViewCounts(source,today)['my-day'],1);
 assert.equal(taskDefaults('my-day',today).due,undefined);
 assert.equal(taskDefaults('my-day',today).todoPlanned,today);
 assert.deepEqual(selectTasks(source,'today',undefined,today).map(t=>t.id),ids('today'));
});
void it('combines relative dates, exact paths, folded title and state in a portable smart list', () => {
 const match = task('Řešit',{todoPlanned:today,due:nextDate(today),lists:['Work/A.md'],important:true,status:'in-progress'});
 const scope = 'smart:name: Work\nplanned: today\ndue: tomorrow\nlist: Work/A.md\nimportant: yes\ntext: resit\nstatus: in-progress';
 assert.deepEqual(selectTasks([...tasks,match,{...match,lists:['A.md']}],scope,undefined,today),[match]);
 assert.deepEqual(selectTasks([match],scope,undefined,nextDate(today)),[]);
 for (const extra of ['due: past','unknown: yes','recurring: invalid']) {
  assert.deepEqual(selectTasks([match],scope+'\n'+extra,undefined,today),[]);
 }
});

void it('anchors flexible repeats on late completion without bringing early completions forward', () => {
 const rule=readRepeat({cadence:'daily',anchor:today,interval:7,afterCompletion:true});
 assert.equal(nextOccurrence(rule,today,'2026-11-10'),'2026-11-17');
 assert.equal(nextOccurrence(rule,today,'2026-11-05'),'2026-11-15');
 assert.equal(nextOccurrence(readRepeat({...rule,cadence:'monthly',interval:1}),today,'2027-01-31'),'2027-02-28');
 assert.throws(()=>readRepeat({...rule,cadence:'weekly',weekdays:[1]}));
});

void it('matches exact Smart List due and planned dates independently of the current day', () => {
 const target = task('target',{due:'2026-11-12',todoPlanned:'2026-11-13'});
 const wrongPlan = task('wrong-plan',{due:'2026-11-12',todoPlanned:'2026-11-12'});
 const wrongDue = task('wrong-due',{due:'2026-11-13',todoPlanned:'2026-11-13'});
 const scope = 'smart:name: Project\nplanned: 2026-11-13\ndue: 2026-11-12';
 assert.deepEqual(selectTasks([target,wrongPlan,wrongDue],scope,undefined,today),[target]);
 assert.deepEqual(selectTasks([target],scope,undefined,'2026-12-01'),[target]);
 assert.deepEqual(selectTasks([target],scope.replace('2026-11-12','2026-02-30'),undefined,today),[]);
});