/** Reject stale success and errors, while letting an in-flight write finish independently. */
export class LatestRead<T> {
 private revision = 0;
 private disposed = false;

 private readonly read: () => Promise<T>;
 constructor(read: () => Promise<T>) { this.read = read; }

 async refresh(accept: (value: T) => void): Promise<void> {
  if (this.disposed) return;
  const revision = ++this.revision;
  let value: T;
  try {
   value = await this.read();
  } catch (error) {
   if (this.current(revision)) throw error;
   return;
  }
  if (this.current(revision)) accept(value);
 }

 dispose(): void { this.disposed = true; }

 private current(revision: number): boolean {
  return !this.disposed && revision === this.revision;
 }
}
