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
