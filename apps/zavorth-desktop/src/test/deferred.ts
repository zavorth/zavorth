export function deferred<T = void>() {
  let resolve!: (value: PromiseLike<T> | T) => void
  let reject!: (reason?: unknown) => void

  const promise = new Promise<T>((successCallback, failureCallback) => {
    resolve = successCallback
    reject = failureCallback
  })

  return { promise, reject, resolve }
}
