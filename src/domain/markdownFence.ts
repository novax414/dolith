export function hasOpenFence(text: string): boolean {
 let fence: string | undefined;
 for (const line of text.split(/\r?\n/)) {
  const run = /^ {0,3}(?:([\x60]{3,})|(~{3,}))(.*)$/.exec(line);
  const marker = run?.[1] ?? run?.[2];
  if (!marker) continue;
  if (!fence) fence = marker;
  else if (fence[0] === marker[0] && marker.length >= fence.length && !run?.[3]?.trim()) fence = undefined;
 }
 return !!fence;
}
