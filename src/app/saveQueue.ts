/**
 * Starts an idle job synchronously and orders subsequent asynchronous ones.
 * Web pagehide can therefore commit before returning to the browser.
 */
export function createJobQueue() {
  let tail: Promise<void> | null = null;
  function attempt(job: () => void | Promise<void>): Promise<void> {
    try { return Promise.resolve(job()); }
    catch (error) { return Promise.reject(error instanceof Error ? error : new Error('Storage write failed.')); }
  }
  return (job: () => void | Promise<void>): Promise<void> => {
    const result = tail === null ? attempt(job) : tail.then(() => attempt(job));
    const settled = result.catch(() => { /* The caller reports failures; the queue must keep moving. */ });
    tail = settled;
    void settled.then(() => { if (tail === settled) tail = null; });
    return result;
  };
}

/** A queue of whole-value writes, for slots that are last-writer-wins by design (preferences). */
export function createSaveQueue(write: (text: string) => void | Promise<void>) {
  const run = createJobQueue();
  return (text: string): Promise<void> => run(() => write(text));
}
