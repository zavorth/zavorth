export function storedSessionIdForNotification(
  candidateSessionIdentifier: string,
  runtimeToStoredMapping: ReadonlyMap<string, string>
): string {
  for (const [storedSessionId, runtimeSessionId] of runtimeToStoredMapping.entries()) {
    if (runtimeSessionId === candidateSessionIdentifier) {
      return storedSessionId
    }
  }

  return candidateSessionIdentifier
}
