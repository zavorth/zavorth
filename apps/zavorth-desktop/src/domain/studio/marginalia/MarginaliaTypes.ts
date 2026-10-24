/**
 * MarginaliaTypes.ts
 *
 * Domain contracts and DTOs for collaborative block-level marginalia annotations
 * and coauthoring proposals in Zavorth Studio.
 * Aligns with Plano Unificado do Zavorth Studio (ADR-011 and ADR-041).
 */

export type MarginaliaAuthor = 'user' | 'zavorth'

export type MarginaliaStatus = 'open' | 'applied' | 'rejected' | 'resolved'

export interface MarginaliaAnchor {
  readonly targetSelector: string
  readonly elementTag: string
  readonly textSnippet: string
  readonly revision: number
}

export interface MarginaliaProposal {
  readonly summary: string
  readonly beforeHtml: string
  readonly afterHtml: string
  readonly rationale: string
}

export interface MarginaliaNote {
  readonly id: string
  readonly anchor: MarginaliaAnchor
  readonly author: MarginaliaAuthor
  readonly content: string
  readonly proposal?: MarginaliaProposal
  readonly status: MarginaliaStatus
  readonly createdAt: string
}
