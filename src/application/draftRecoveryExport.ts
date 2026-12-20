import { isDetailDirty } from './detailSession.ts';
import type { DetailSession } from './detailSession';

/** An explicit, local copy of editable intent. Never export the baseline note or save anything here. */
export function recoveryDraftText(session: DetailSession): string | undefined {
 const drafts = Object.values(session.details).filter(isDetailDirty).map(({ document, edit }) => ({
  path: document.task.path,
  ...edit,
 }));
 return drafts.length ? JSON.stringify({ drafts }, null, 2) : undefined;
}
