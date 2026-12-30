/** Runs tasks one at a time, in order. Tasks aborted while waiting never start. */
export function createSerialQueue() {
  let last: Promise<unknown> = Promise.resolve();

  return function run<T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> {
    const result = last.then(() => {
      signal.throwIfAborted();
      return task();
    });
    last = result.catch(() => {});
    return result;
  };
}
