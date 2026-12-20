export interface TaskDocument {
 task: import('./task').Task;
 body: string;
 source: string;
}
export interface TaskEdit {
 title: string;
 body: string;
 todoPlanned?: string;
 due?: string;
 reminderAt?: string | null;
 reminderOffset?: number | null;
 taskTime?: import('./reminderTime').TaskTime | null;
 repeatRule?: import('./recurrence').RepeatRule | null;
 important?: boolean;
 lists: string[];
 related: string[];
}
