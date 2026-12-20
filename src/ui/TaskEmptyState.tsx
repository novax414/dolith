export const taskEmptyMessages = new Map([
 ['done', 'Nothing completed yet'],
 ['today', 'No tasks due today or overdue'],
 ['my-day', 'Use Add to My Day on a task or create one here'],
 ['upcoming', 'No tasks due after today'],
 ['important', 'Star a task to see it here'],
 ['inbox', 'Inbox is clear'],
 ['recurring', 'Set a repeat schedule to see a task here'],
]);

export function TaskEmptyState({ scope, searching, filtered, firstTask, disabled, create, smart, resetStatus }: {
 scope: string; searching: boolean; filtered: boolean; firstTask: boolean; disabled: boolean; smart?: boolean; resetStatus?: () => void; create: (trigger: HTMLButtonElement) => void;
}) {
 const message = searching
  ? (filtered ? 'No matching tasks' : 'Search task names, lists and descriptions')
  : smart ? 'No tasks match this smart list' : taskEmptyMessages.get(scope) ?? 'No tasks yet';
 return <div className="todo-empty">
  <span>{message}</span>
  {resetStatus && <button className="todo-quiet-button" type="button" onClick={resetStatus}>Clear status filter</button>}
  {firstTask && <div className="todo-first-task">
   <p>Each task is a Markdown note in your vault. You can link it to a project note or add it to a list.</p>
   <button type="button" className="mod-cta" data-capture-return="first-task" disabled={disabled} onClick={event => create(event.currentTarget)}>Create your first task</button>
  </div>}
 </div>;
}
