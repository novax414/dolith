import type { ListAppearance } from './listAppearance';
import type { TaskList } from './task';
export interface ListDocument { list: TaskList; source: string; body: string }
export interface ListEdit { title: string; body: string; archived: boolean; appearance?: ListAppearance }
export interface MembershipChange { path: string; before: string; after: string }
export interface ListRemoval { document: ListDocument; members: MembershipChange[]; blockers: string[] }
