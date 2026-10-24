/**
 * ModeDraftBuilder.ts
 *
 * Pure domain logic synthesizing structured ModeDraftSpecs from natural language requests.
 * Enforces fail-closed validation, security tier authority ceilings, and strictly
 * prevents overwriting native core/* modes.
 */

import type { ModeDraftSpec, ModeSecurityTier } from './ModeTypes.ts'

export interface ModeDraftRequest {
  readonly naturalLanguage: string
  readonly authorityCeiling?: ModeSecurityTier
  readonly requestedBy?: string
}

export class ModeDraftBuilder {
  private static readonly RESERVED_CORE_MODES = new Set([
    'core/build',
    'core/plan',
    'core/compose',
    'core/max'
  ])

  /**
   * Builds and validates a ModeDraftSpec from a natural language request.
   */
  static buildDraft(request: ModeDraftRequest): ModeDraftSpec {
    const raw = request.naturalLanguage.trim()
    if (!raw) {
      throw new Error('Mode authoring request cannot be empty')
    }

    const ceiling = request.authorityCeiling ?? 'workspace'
    const slug = this.deriveSlug(raw)
    const modeId = `custom/${slug}`

    if (this.RESERVED_CORE_MODES.has(modeId) || slug.startsWith('core-')) {
      throw new Error('Custom modes cannot overwrite or namespace under core/*')
    }

    const name = this.deriveDisplayName(slug)
    const isReadOnly = this.detectReadOnlyIntent(raw)
    const securityTier: ModeSecurityTier = isReadOnly
      ? 'read-only'
      : ceiling === 'read-only'
      ? 'read-only'
      : 'workspace'

    const allowed = this.deriveAllowedCapabilities(raw, securityTier)
    const prohibited = this.deriveProhibitedCapabilities(securityTier)
    const tools = this.deriveTools(securityTier)
    const plainSummary = this.generateSummary(name, securityTier, allowed, prohibited)

    return {
      id: modeId,
      name,
      description: raw,
      extendsMode: isReadOnly ? 'core/plan' : 'core/build',
      allowedCapabilities: allowed,
      prohibitedCapabilities: prohibited,
      tools,
      securityTier,
      plainSummary,
      promptSystem: `You are operating under custom mode "${name}". Adhere strictly to the capability tier [${securityTier}].`,
      createdAt: new Date().toISOString()
    }
  }

  private static deriveSlug(input: string): string {
    const sanitized = input
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join('-')

    return sanitized || 'specialist-agent'
  }

  private static deriveDisplayName(slug: string): string {
    return slug
      .split('-')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
  }

  private static detectReadOnlyIntent(text: string): boolean {
    const lower = text.toLowerCase()
    return (
      lower.includes('read only') ||
      lower.includes('read-only') ||
      lower.includes('sem editar') ||
      lower.includes('no write') ||
      lower.includes('auditor') ||
      lower.includes('review only') ||
      lower.includes('somente leitura')
    )
  }

  private static deriveAllowedCapabilities(
    text: string,
    tier: ModeSecurityTier
  ): readonly string[] {
    const capabilities: string[] = ['read_files', 'search_files', 'synthesize_insights']
    if (tier !== 'read-only') {
      capabilities.push('edit_files', 'propose_changes', 'run_tests')
    }
    if (text.toLowerCase().includes('security') || text.toLowerCase().includes('seguran')) {
      capabilities.push('security_audit', 'vulnerability_scan')
    }
    return capabilities
  }

  private static deriveProhibitedCapabilities(
    tier: ModeSecurityTier
  ): readonly string[] {
    const prohibited: string[] = ['arbitrary_eval', 'credential_leak']
    if (tier === 'read-only') {
      prohibited.push('file_mutation', 'shell_command_execution', 'destructive_operations')
    }
    return prohibited
  }

  private static deriveTools(tier: ModeSecurityTier): readonly string[] {
    if (tier === 'read-only') {
      return ['read_file', 'grep_search', 'list_dir', 'inspect_syntax']
    }
    return ['read_file', 'edit_file', 'write_file', 'run_command', 'grep_search']
  }

  private static generateSummary(
    name: string,
    tier: ModeSecurityTier,
    allowed: readonly string[],
    prohibited: readonly string[]
  ): string {
    if (tier === 'read-only') {
      return `${name} operates in read-only analysis tier. Can inspect and search codebase safely without modifying workspace files or executing shell commands.`
    }
    return `${name} operates in standard workspace tier. Can inspect, propose modifications, and run verified test commands with user visibility.`
  }
}
