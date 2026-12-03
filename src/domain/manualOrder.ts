export function readOrder(value: unknown): string[] {
 return Array.isArray(value) ? [...new Set(value.filter((key): key is string => typeof key === 'string' && !!key))] : [];
}

export function appendMissing(order: readonly string[], keys: readonly string[]): string[] {
 return [...new Set([...order, ...keys])];
}

export function orderByKeys<T>(items: readonly T[], order: readonly string[], key: (item: T) => string): T[] {
 const rank = new Map(order.map((id, index) => [id, index]));
 return [...items].sort((a, b) => (rank.get(key(a)) ?? order.length) - (rank.get(key(b)) ?? order.length));
}

export function moveWithinOrder(order: readonly string[], visible: readonly string[], from: string, to: string, after: boolean): string[] {
 if (from === to || !visible.includes(from) || !visible.includes(to)) return [...order];
 const reordered = visible.filter(key => key !== from);
 reordered.splice(reordered.indexOf(to) + Number(after), 0, from);
 const members = new Set(visible);
 let index = 0;
 return appendMissing(order, visible).map(key => members.has(key) ? reordered[index++]! : key);
}
