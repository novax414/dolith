export type WeekStart = 0 | 1;

export function weekdayColumn(date: Date, start: WeekStart): number {
 return (date.getDay() - start + 7) % 7;
}

export function shiftCalendarDay(date: Date, offset: number): Date {
 const next = new Date(date);
 next.setDate(next.getDate() + offset);
 return next;
}

export function weekDays(selected: Date, start: WeekStart): Date[] {
 const offset = weekdayColumn(selected, start);
 return Array.from({ length: 7 }, (_, index) => shiftCalendarDay(selected, index - offset));
}

/** Build a calendar grid from local civil dates, preserving the time of day across DST. */
export function monthDays(first: Date, start: WeekStart, fitMonth = false): Date[] {
 const offset = weekdayColumn(first, start);
 const end = new Date(first);
 end.setMonth(end.getMonth() + 1, 0);
 const length = fitMonth ? Math.ceil((offset + end.getDate()) / 7) * 7 : 42;
 return Array.from({ length }, (_, index) => {
  const date = new Date(first);
  date.setDate(1 - offset + index);
  return date;
 });
}
