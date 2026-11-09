import type {
  ToolApprovalDecision,
  ToolApprovalMode,
  ToolApprovalRequest
} from './models'

const SAFE_READ_ONLY_TOOLS = new Set<string>([
  'read_file',
  'list_directory',
  'search_files',
  'search_web',
  'get_status',
  'inspect_code',
  'read_log'
])

const DESTRUCTIVE_COMMAND_INDICATORS = [
  'rm ',
  'rmdir',
  'del ',
  'format ',
  'drop table',
  'delete from',
  'kill ',
  'taskkill',
  'git reset --hard',
  'git clean -fd'
]

export interface GateEvaluationResult {
  readonly requiresApproval: boolean
  readonly reason?: string
}

export class ToolExecutionGate {
  private readonly sessionGrants = new Map<string, Set<string>>()
  private readonly globalGrants = new Set<string>()

  evaluate(request: ToolApprovalRequest, mode: ToolApprovalMode): GateEvaluationResult {
    if (this.globalGrants.has(request.toolName)) {
      return { requiresApproval: false, reason: 'Permanently authorized in global policy.' }
    }

    const sessionSet = this.sessionGrants.get(request.sessionId)
    if (sessionSet && sessionSet.has(request.toolName)) {
      return { requiresApproval: false, reason: 'Authorized for the active session lifetime.' }
    }

    if (mode === 'off') {
      if (this.isExplicitlyDestructive(request)) {
        return {
          requiresApproval: true,
          reason: 'Command carries critical data-loss patterns and requires explicit operator confirmation.'
        }
      }
      return { requiresApproval: false }
    }

    if (mode === 'manual') {
      return {
        requiresApproval: true,
        reason: 'Manual approval mode is active for all agent tool executions.'
      }
    }

    // mode === 'smart'
    if (SAFE_READ_ONLY_TOOLS.has(request.toolName) && !this.isExplicitlyDestructive(request)) {
      return { requiresApproval: false, reason: 'Safe read-only operation authorized under smart mode.' }
    }

    return {
      requiresApproval: true,
      reason: 'State-modifying or external execution requires operator authorization under smart mode.'
    }
  }

  grant(sessionId: string, toolName: string, decision: ToolApprovalDecision): void {
    if (decision === 'always') {
      this.globalGrants.add(toolName)
      return
    }

    if (decision === 'session') {
      let set = this.sessionGrants.get(sessionId)
      if (!set) {
        set = new Set<string>()
        this.sessionGrants.set(sessionId, set)
      }
      set.add(toolName)
      return
    }

    if (decision === 'deny') {
      const set = this.sessionGrants.get(sessionId)
      if (set) {
        set.delete(toolName)
      }
      this.globalGrants.delete(toolName)
    }
  }

  revoke(sessionId: string, toolName?: string): void {
    if (toolName) {
      const set = this.sessionGrants.get(sessionId)
      if (set) {
        set.delete(toolName)
      }
      this.globalGrants.delete(toolName)
      return
    }

    this.sessionGrants.delete(sessionId)
  }

  private isExplicitlyDestructive(request: ToolApprovalRequest): boolean {
    if (request.isDestructive) return true

    const command = request.command.toLowerCase()
    return DESTRUCTIVE_COMMAND_INDICATORS.some(indicator => command.includes(indicator))
  }
}
