/**
 * ModeTypes.ts
 *
 * Core domain contracts and DTOs for Zavorth Mode System on the Desktop surface.
 * Aligns with PLANO DOS MODOS, ADR-MODES-010, and ADR-041.
 */

export type ModeSecurityTier = 'read-only' | 'workspace' | 'privileged'

export type ModeSource = 'core' | 'custom'

export interface ModeUiMetadata {
  readonly color: string
  readonly icon: string
}

export interface ModeView {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly source: ModeSource
  readonly version: number
  readonly status: 'active' | 'draft' | 'archived'
  readonly securityTier: ModeSecurityTier
  readonly ui: ModeUiMetadata
}

export interface ModeDraftSpec {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly extendsMode: string
  readonly allowedCapabilities: readonly string[]
  readonly prohibitedCapabilities: readonly string[]
  readonly tools: readonly string[]
  readonly securityTier: ModeSecurityTier
  readonly plainSummary: string
  readonly promptSystem: string
  readonly createdAt: string
}

export interface ModeStateSnapshot {
  readonly sessionId: string
  readonly currentMode: string
  readonly pendingSwitch: {
    readonly target: string
    readonly approved: boolean
    readonly reason: string
  } | null
  readonly effectiveCapabilities: readonly string[]
  readonly effectiveTier: ModeSecurityTier
  readonly version: number
}
