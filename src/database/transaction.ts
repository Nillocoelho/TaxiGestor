/**
 * Shared transaction runner for both adapters.
 * - Top-level transactions are queued so two screens never interleave BEGIN/COMMIT.
 * - A transaction started inside another one becomes a SAVEPOINT (repositories call each other).
 */
export function createTransactionRunner(exec: (sql: string) => Promise<void>) {
  let depth = 0;
  let queue: Promise<unknown> = Promise.resolve();

  async function nested<T>(fn: () => Promise<T>): Promise<T> {
    const name = `sp_${depth}`;
    await exec(`SAVEPOINT ${name}`);
    depth++;
    try {
      const out = await fn();
      depth--;
      await exec(`RELEASE ${name}`);
      return out;
    } catch (e) {
      depth--;
      await exec(`ROLLBACK TO ${name}`);
      await exec(`RELEASE ${name}`);
      throw e;
    }
  }

  async function topLevel<T>(fn: () => Promise<T>): Promise<T> {
    await exec('BEGIN IMMEDIATE');
    depth = 1;
    try {
      const out = await fn();
      depth = 0;
      await exec('COMMIT');
      return out;
    } catch (e) {
      depth = 0;
      await exec('ROLLBACK');
      throw e;
    }
  }

  return function transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (depth > 0) return nested(fn);
    const run = queue.then(() => topLevel(fn));
    queue = run.catch(() => undefined);
    return run;
  };
}
