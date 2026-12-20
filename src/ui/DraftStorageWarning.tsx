import { useEffect, useRef, useState } from 'react';

type CopyOutcome = { source: string; kind: 'copied' | 'manual' };

export function DraftStorageWarning({ text }: { text?: string }) {
 const [outcome, setOutcome] = useState<CopyOutcome>();
 const latestCopy = useRef(0);
 const manualText = useRef<HTMLTextAreaElement>(null);
 const showManual = outcome?.kind === 'manual' && !!text;
 const copied = outcome?.kind === 'copied' && outcome.source === text;
 useEffect(() => {
  if (showManual) {
   manualText.current?.focus();
   manualText.current?.select();
  }
 }, [showManual]);

 async function copy(owner: Document, source: string): Promise<void> {
  const request = ++latestCopy.current;
  let kind: CopyOutcome['kind'];
  try {
   const clipboard = owner.defaultView?.navigator.clipboard;
   if (!clipboard) throw Error('Clipboard unavailable');
   await clipboard.writeText(source);
   kind = 'copied';
  } catch {
   kind = 'manual';
  }
  if (request === latestCopy.current) setOutcome({ source, kind });
 }

 return <div className="todo-error todo-draft-storage">
  <p role="alert">{text
   ? 'Local backup couldn’t be saved. Copy your drafts before closing Dolith.'
   : 'Local draft storage is unavailable.'}</p>
  {text && <button type="button" className="todo-quiet-button" onClick={event => { void copy(event.currentTarget.ownerDocument, text); }}>Copy unsaved drafts</button>}
  {copied && <span className="todo-draft-storage-status" role="status">Drafts copied.</span>}
  {showManual && <label className="todo-draft-storage-manual">
   <span>Copy manually. The clipboard is unavailable.</span>
   <textarea aria-label="Unsaved draft text" ref={manualText} readOnly rows={4} value={text} />
  </label>}
 </div>;
}
