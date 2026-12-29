const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 5 * 60_000;

/** Doubles each time, up to five minutes, with some randomness to spread phones out. */
export function retryDelay(failures: number, random = Math.random()): number {
  const delay = Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), LONGEST_RETRY_MS);
  return delay * (0.75 + random / 2);
}

/**
 * Returns a function that asks for a sync. Only one runs at a time. Asking during
 * a run causes one more afterward. A failed run is retried after a growing delay.
 */
export function createSyncWorker(run: () => Promise<void>): () => Promise<void> {
  let running = false;
  let askedAgain = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return async function requestSync() {
    if (running) {
      askedAgain = true;
      return;
    }
    clearTimeout(timer);
    running = true;
    try {
      do {
        askedAgain = false;
        await run();
      } while (askedAgain);
      failures = 0;
    } catch (error) {
      failures += 1;
      console.info('Sync did not finish and will be retried', error);
      timer = setTimeout(() => void requestSync(), retryDelay(failures));
    } finally {
      running = false;
    }
  };
}
