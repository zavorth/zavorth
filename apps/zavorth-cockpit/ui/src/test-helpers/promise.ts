export type DeferredPromiseHarness<TValue = void> = {
  promise: Promise<TValue>;
  resolve: (resolvedValue: TValue | PromiseLike<TValue>) => void;
  reject: (rejectionReason?: unknown) => void;
};

export function createDeferred<TValue = void>(): DeferredPromiseHarness<TValue> {
  let resolvePromise!: (resolvedValue: TValue | PromiseLike<TValue>) => void;
  let rejectPromise!: (rejectionReason?: unknown) => void;

  const promiseInstance = new Promise<TValue>((onSuccess, onFailure) => {
    resolvePromise = onSuccess;
    rejectPromise = onFailure;
  });

  return {
    promise: promiseInstance,
    resolve: resolvePromise,
    reject: rejectPromise,
  };
}

export function withinTest<T>(work: PromiseLike<T>, signal: AbortSignal): Promise<Awaited<T>> {
  let onAbort = (): void => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      const reason: unknown = signal.reason;
      reject(reason instanceof Error ? reason : new Error("test aborted", { cause: reason }));
    };
  });
  if (signal.aborted) {
    onAbort();
  } else {
    signal.addEventListener("abort", onAbort, { once: true });
  }
  return Promise.race([work, aborted]).finally(() => {
    signal.removeEventListener("abort", onAbort);
  });
}
