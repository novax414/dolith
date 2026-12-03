declare const __TODO_PUBLIC_BUILD__: boolean;
const publicBuild = typeof __TODO_PUBLIC_BUILD__ !== 'undefined' && __TODO_PUBLIC_BUILD__;

export function allowsVault(name: string): boolean {
 return publicBuild || name === 'ToDo Dev';
}
