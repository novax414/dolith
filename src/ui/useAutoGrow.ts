import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';
/** Natural-height textareas stay inside the host scroll flow, including after resize. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, active = true) {
 useLayoutEffect(() => {
  const element = ref.current; if (!element) return;
  const resize = () => { element.setCssProps({ '--todo-editor-height': 'auto' }); element.setCssProps({ '--todo-editor-height': element.scrollHeight + 'px' }); };
  resize(); let width = element.clientWidth;
  const observer = new ResizeObserver(() => { if (element.clientWidth !== width) { width = element.clientWidth; resize(); } });
  observer.observe(element); return () => observer.disconnect();
 }, [ref, value, active]);
}
