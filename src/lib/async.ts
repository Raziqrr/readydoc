/** Name carried by errors raised when work is cancelled through an AbortSignal. */
export const ABORT_ERROR_NAME = 'AbortError';

export function createAbortError(message = 'The operation was aborted.'): Error {
  const error = new Error(message);
  error.name = ABORT_ERROR_NAME;
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === ABORT_ERROR_NAME;
}

/**
 * Maps `items` through `task` with at most `limit` tasks running at once, keeping result order.
 * Stops starting new work once `signal` aborts (rejecting with an AbortError) or any task fails
 * (rejecting with that task's error).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const workerCount = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  let nextIndex = 0;
  let failure: { error: unknown } | null = null;

  const worker = async (): Promise<void> => {
    while (failure === null && !signal?.aborted) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      try {
        results[index] = await task(items[index], index);
      } catch (error) {
        failure = failure ?? { error };
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, worker));
  if (failure !== null) throw (failure as { error: unknown }).error;
  if (signal?.aborted) throw createAbortError();
  return results;
}
