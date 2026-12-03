export function isDate(value: unknown): value is string {
 if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const [year, month, day] = value.split('-').map(Number);
 if (!year || !month || !day) return false;
 const date = new Date(0);
 date.setUTCFullYear(year, month - 1, day);
 return date.toISOString().slice(0, 10) === value;
}

export function isoInstant(value: unknown): string | undefined {
 if (typeof value !== 'string' || !isDate(value.slice(0, 10)) ||
  !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return undefined;
 const time = Date.parse(value);
 return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

export function readTaskDateTime(value: unknown): string | undefined {
 return isDate(value) ? value : isoInstant(value);
}
