export const DETAIL_WIDTH_MIN = 280;
export const DETAIL_WIDTH_MAX = 560;
export const SPLIT_VIEW_MIN = 760;

export function clampDetailWidth(value: number, max = DETAIL_WIDTH_MAX): number {
 return Math.round(Math.max(DETAIL_WIDTH_MIN, Math.min(max, value)));
}

export function readDetailWidth(value: unknown): number {
 return typeof value === 'number' && Number.isFinite(value) ? clampDetailWidth(value) : 344;
}

export function detailWidthLimit(leafWidth: number): number {
 // Reserve the list column, splitter, view padding and scrollbar.
 return clampDetailWidth(leafWidth - 460);
}
