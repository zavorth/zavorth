export class NotificationActionResolver {
  public static extractIndex(actionPayload: unknown, fallbackPosition: unknown): number | null {
    if (actionPayload && typeof actionPayload === 'object' && 'actionIndex' in actionPayload) {
      const candidateIndex = (actionPayload as { actionIndex?: unknown }).actionIndex
      if (typeof candidateIndex === 'number' && Number.isInteger(candidateIndex)) {
        return candidateIndex
      }
    }

    if (typeof fallbackPosition === 'number' && Number.isInteger(fallbackPosition)) {
      return fallbackPosition
    }

    return null
  }

  public static resolveFromList<T>(
    registeredActions: readonly T[],
    actionPayload: unknown,
    fallbackPosition: unknown
  ): T | null {
    const targetIndex = this.extractIndex(actionPayload, fallbackPosition)

    if (targetIndex === null || targetIndex < 0 || targetIndex >= registeredActions.length) {
      return null
    }

    return registeredActions[targetIndex] ?? null
  }
}

export function resolveNotificationAction<T>(
  actions: readonly T[],
  actionEvent: unknown,
  legacyIndex: unknown
): T | null {
  return NotificationActionResolver.resolveFromList(actions, actionEvent, legacyIndex)
}
