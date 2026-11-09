export type SovereignDeferred<TValue = void> = {
  promise: Promise<TValue>;
  resolve: (value: TValue | PromiseLike<TValue>) => void;
  reject: (reason?: unknown) => void;
};

export function createSovereignDeferred<TValue = void>(): SovereignDeferred<TValue> {
  let resolveNotifier!: (resolvedValue: TValue | PromiseLike<TValue>) => void;
  let rejectNotifier!: (rejectionReason?: unknown) => void;

  const promiseInstance = new Promise<TValue>((onSuccess, onFailure) => {
    resolveNotifier = onSuccess;
    rejectNotifier = onFailure;
  });

  return {
    promise: promiseInstance,
    resolve: resolveNotifier,
    reject: rejectNotifier,
  };
}

export const createDeferred = createSovereignDeferred;
