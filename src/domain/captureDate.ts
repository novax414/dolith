import type { RepeatRule } from './recurrence';
import { isDate } from './taskDates.ts';

export interface CaptureDate { due: string; rule?: RepeatRule }
interface CaptureSuggestion extends CaptureDate { title: string; phrase: string }
export type CaptureParser = (phrase: string, today: string) => CaptureDate | undefined;

export function captureWeekday(date: string): number {
 return new Date(date + 'T00:00:00Z').getUTCDay();
}

export function addCaptureDays(date: string, count: number): string {
 const day = new Date(date + 'T00:00:00Z');
 day.setUTCDate(day.getUTCDate() + count);
 return day.toISOString().slice(0, 10);
}

export function captureCalendarDate(today: string, month: number, day: number, year?: number): string | undefined {
 const start = year ?? Number(today.slice(0, 4));
 const end = year ?? Math.min(start + 8, 9999);
 for (let candidate = start; candidate <= end; candidate++) {
  const date = [String(candidate).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  if (isDate(date) && (year !== undefined || date >= today)) return date;
 }
 return undefined;
}

export function foldCapturePhrase(text: string): string {
 return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const middleDate = /^(?:(?:the )?day after tomorrow|today|tomorrow|(?:az )?(?:dnes|dneska|zitra|pozitri))\.?$/u;
const repeatTail = /(?:^|\s)every (?:(?:other|\d+) )?(?:days?|weeks?|months?|years?)$/u;
const precedingModifier = /(?:^|[^\p{L}\p{N}])(?:every|starting|from|in|on|by|next|this|after|before|not|until|and|or|kazdy|kazde|kazdou|kazdych|pristi|tento|tuhle|tuto|ve|v|do|za|az|ne|nebo|a)(?:\s+(?:other|\d+))?$/u;
const followingModifier = /^(?:starting\b|from\b|on\b|and\b|or\b|nebo\b|a (?:dnes|dneska|zitra|pozitri)\b|pocinaje\b|\d{4}\b)/u;
const unsupportedTime = /(?:^|[^\p{L}\p{N}])(?:\d{1,2}:\d{2}|(?:at|v|ve|o)\s+\d{1,2}(?:[.:]\d{2})?(?:\s*(?:a\.?m\.?|p\.?m\.?))?)(?![\p{L}\p{N}.])/iu;

/** Compare normalized phrases, but remove them from the original text only on confirmation. */
export function suggestCaptureDate(input: string, today: string, ...parsers: CaptureParser[]): CaptureSuggestion | undefined {
 if (!isDate(today)) return;
 const text = input.trim();
 const words = [...text.matchAll(/\S+/gu)];
 if (words.length < 2) return;
 const literalPattern = /\[\[[^\]]*\]\]|\x60[^\x60]*\x60|"[^"]*"|„[^“]*“|“[^”]*”|«[^»]*»/gu;
 const literals = [...text.matchAll(literalPattern)].map(match => ({ start: match.index, end: match.index + match[0].length }));
 const outsideLiterals = text.replace(literalPattern, ' ');
 if (unsupportedTime.test(outsideLiterals)) return;

 const matches: { start: number; end: number; schedule: CaptureDate; phrase: string }[] = [];
 for (const [index, word] of words.entries()) {
  const start = word.index;
  const before = text.slice(0, start).trimEnd();
  const context = foldCapturePhrase(before).replace(/\s+/gu, ' ');
  if (precedingModifier.test(context) || repeatTail.test(context)) continue;
  for (let last = index; last < words.length; last++) {
   const edge = index === 0 || last === words.length - 1;
   if (!edge && last - index >= 4) continue;
   const end = words[last]!.index + words[last]![0].length;
   if (literals.some(literal => start < literal.end && literal.start < end)) continue;
   const phrase = text.slice(start, end).replace(/[,;:!?]+$/u, '');
   if (!phrase || (!edge && !middleDate.test(foldCapturePhrase(phrase).replace(/\s+/gu, ' ')))) continue;
   const after = text.slice(end).trimStart();
   if (!/[,;:!?]$/u.test(text.slice(start, end)) && followingModifier.test(foldCapturePhrase(after))) continue;
   for (const parse of parsers) {
    const normalized = phrase.replace(/\s+/gu, ' ');
    let schedule: CaptureDate | undefined;
    try { schedule = parse(normalized, today) ?? (normalized.endsWith('.') ? parse(normalized.slice(0, -1), today) : undefined); }
    catch { continue; } // Proposed date exceeds the supported calendar.
    if (!schedule || !isDate(schedule.due)) continue;
    matches.push({ start, end, schedule, phrase });
    break;
   }
  }
 }
 // Prefer a complete phrase (e.g. "the day after tomorrow"), but leave competing dates as text.
 const complete = matches.filter(match => !matches.some(other => other.start <= match.start && other.end >= match.end &&
  (other.start < match.start || other.end > match.end)));
 if (complete.length !== 1) return;
 const { start, end, phrase, schedule } = complete[0]!;
 const before = text.slice(0, start).replace(/(?:\s+[-–—]|[,;:])?\s*$/u, '');
 const after = text.slice(end).replace(/^\s*(?:[,;:]|[-–—](?=\s))?\s*/u, '');
 const title = [before, after].filter(Boolean).join(' ');
 if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)) return;
 return { title, phrase, ...schedule };
}
