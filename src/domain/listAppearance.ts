export const LIST_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'cyan', 'blue', 'indigo', 'purple', 'pink'] as const;

export interface ListAppearance {
 color?: typeof LIST_COLORS[number];
 icon?: string;
}

export function listAppearance(color: unknown, icon: unknown): ListAppearance {
 return { color: LIST_COLORS.find(value => value === color), icon: typeof icon === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(icon) ? icon : undefined };
}
