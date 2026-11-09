export function storedSessionIdForNotification(
  incomingId: string,
  runtimeIdByStoredSessionId: ReadonlyMap<string, string>
): string {
  for (const [storedIdentifier, activeRuntimeId] of runtimeIdByStoredSessionId.entries()) {
    if (activeRuntimeId === incomingId) {
      return storedIdentifier
    }
  }

  return incomingId
}
