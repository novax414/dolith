export type ChangeResult<T> =
 | { applied: false; error: unknown }
 | { applied: true; snapshot: T }
 | { applied: true; refreshError: unknown };

// A refresh failure after a successful write must never be reported as a failed write.
export async function performChange<T>(action: () => Promise<unknown>, refresh: () => Promise<T>): Promise<ChangeResult<T>> {
 try { await action(); } catch (error) { return { applied: false, error }; }
 try { return { applied: true, snapshot: await refresh() }; }
 catch (refreshError) { return { applied: true, refreshError }; }
}
