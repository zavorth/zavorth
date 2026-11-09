/**
 * Restoration coordinate targeting a specific user message turn in session history.
 */
export interface RestoreMessageTarget {
  readonly text: string
  readonly userOrdinal: number | null
}
