import { describe, expect, it } from 'vitest';
import { createAbortError, isAbortError, mapWithConcurrency } from '../src/lib/async';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('mapWithConcurrency', () => {
  it('keeps result order and never runs more than the limit at once', async () => {
    let active = 0;
    let peak = 0;
    const results = await mapWithConcurrency([5, 1, 4, 2, 3], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await sleep(value);
      active -= 1;
      return value * 10;
    });
    expect(results).toEqual([50, 10, 40, 20, 30]);
    expect(peak).toBe(2);
  });

  it('handles empty input and clamps nonsense limits', async () => {
    expect(await mapWithConcurrency([], 4, async () => 1)).toEqual([]);
    expect(await mapWithConcurrency([1, 2], 0, async (n) => n)).toEqual([1, 2]);
  });

  it('rejects with the first task error and starts no further work', async () => {
    const started: number[] = [];
    await expect(
      mapWithConcurrency([1, 2, 3, 4, 5, 6], 1, async (n) => {
        started.push(n);
        if (n === 2) throw new Error('boom');
        return n;
      })
    ).rejects.toThrow('boom');
    expect(started).toEqual([1, 2]);
  });

  it('stops scheduling and rejects with an AbortError once aborted', async () => {
    const controller = new AbortController();
    const started: number[] = [];
    const pending = mapWithConcurrency(
      [1, 2, 3, 4],
      1,
      async (n) => {
        started.push(n);
        if (n === 2) controller.abort();
        await sleep(1);
        return n;
      },
      controller.signal
    );
    await expect(pending).rejects.toSatisfy(isAbortError);
    expect(started).toEqual([1, 2]);
  });

  it('recognises abort errors by name only', () => {
    expect(isAbortError(createAbortError())).toBe(true);
    expect(isAbortError(new Error('other'))).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
  });
});
