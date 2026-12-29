import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSyncWorker, retryDelay } from './worker';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('waits longer after each failure, up to about five minutes', () => {
  expect([1, 2, 3, 4].map((n) => retryDelay(n, 0.5))).toEqual([2000, 4000, 8000, 16000]);
  expect(retryDelay(50, 0.5)).toBe(300_000);
});

it('retries by itself until a run succeeds, then stops', async () => {
  const run = vi.fn(async () => {});
  run.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  await createSyncWorker(run)();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(run).toHaveBeenCalledTimes(3);
});

it('never overlaps, and runs once more if asked during a run', async () => {
  let finish = () => {};
  const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const requestSync = createSyncWorker(run);
  const first = requestSync();
  void requestSync();
  void requestSync();
  expect(run).toHaveBeenCalledTimes(1);
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(run).toHaveBeenCalledTimes(2);
  finish();
  await first;
  expect(run).toHaveBeenCalledTimes(2);
});
