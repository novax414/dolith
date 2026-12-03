import { useEffect, useRef } from 'react';
export type RenderMarkdown = (text: string, element: HTMLElement, path: string, mode?: 'inline') => () => void;
export function InlineMarkdownPreview({ text, path, render, id }: { text: string; path: string; render: RenderMarkdown; id: string }) {
 const element = useRef<HTMLSpanElement>(null);
 useEffect(() => element.current ? render(text, element.current, path, 'inline') : undefined, [text, path, render]);
 return <span id={id} className="todo-task-description-preview" ref={element} />;
}

export function MarkdownPreview({ text, path, render }: { text: string; path: string; render: RenderMarkdown }) {
 const element = useRef<HTMLDivElement>(null);
 useEffect(() => element.current ? render(text, element.current, path) : undefined, [text, path, render]);
 return <div className="todo-description-preview markdown-rendered" ref={element} />;
}
