export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertNoBrowserErrors(consoleErrors) {
  if (consoleErrors.length > 0) {
    throw new Error(`Browser errors:\n${consoleErrors.join('\n')}`);
  }
}
