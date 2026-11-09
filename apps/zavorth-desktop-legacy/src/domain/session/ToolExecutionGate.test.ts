import { describe, expect, it } from 'vitest'

import type { ToolApprovalRequest } from './models'
import { ToolExecutionGate } from './ToolExecutionGate'

describe('ToolExecutionGate Domain Service', () => {
  const sessionId = 'session-gate-test'

  const readRequest: ToolApprovalRequest = {
    id: 'req-1',
    sessionId,
    toolName: 'read_file',
    command: 'read_file src/domain/models.ts',
    description: 'Read source code',
    args: { path: 'src/domain/models.ts' },
    requestedAt: 1000,
    allowPermanent: true
  }

  const mutatingRequest: ToolApprovalRequest = {
    id: 'req-2',
    sessionId,
    toolName: 'execute_command',
    command: 'npm install lodash',
    description: 'Install dependency package',
    args: { command: 'npm install lodash' },
    requestedAt: 2000,
    allowPermanent: true
  }

  const destructiveRequest: ToolApprovalRequest = {
    id: 'req-3',
    sessionId,
    toolName: 'execute_command',
    command: 'rm -rf ./build',
    description: 'Delete directory recursively',
    args: { command: 'rm -rf ./build' },
    requestedAt: 3000,
    allowPermanent: false,
    isDestructive: true
  }

  describe('smart mode', () => {
    it('allows read-only tools without approval', () => {
      const gate = new ToolExecutionGate()
      const result = gate.evaluate(readRequest, 'smart')
      expect(result.requiresApproval).toBe(false)
    })

    it('requires approval for state-mutating commands', () => {
      const gate = new ToolExecutionGate()
      const result = gate.evaluate(mutatingRequest, 'smart')
      expect(result.requiresApproval).toBe(true)
      expect(result.reason).toContain('State-modifying')
    })
  })

  describe('manual mode', () => {
    it('requires approval even for read-only tools', () => {
      const gate = new ToolExecutionGate()
      const result = gate.evaluate(readRequest, 'manual')
      expect(result.requiresApproval).toBe(true)
      expect(result.reason).toContain('Manual approval mode')
    })
  })

  describe('off mode', () => {
    it('passes standard operations without approval', () => {
      const gate = new ToolExecutionGate()
      const result = gate.evaluate(mutatingRequest, 'off')
      expect(result.requiresApproval).toBe(false)
    })

    it('intercepts critical data-loss commands even in off mode', () => {
      const gate = new ToolExecutionGate()
      const result = gate.evaluate(destructiveRequest, 'off')
      expect(result.requiresApproval).toBe(true)
      expect(result.reason).toContain('critical data-loss')
    })
  })

  describe('grant policies', () => {
    it('honors session grant for subsequent executions', () => {
      const gate = new ToolExecutionGate()
      expect(gate.evaluate(mutatingRequest, 'manual').requiresApproval).toBe(true)

      gate.grant(sessionId, mutatingRequest.toolName, 'session')
      expect(gate.evaluate(mutatingRequest, 'manual').requiresApproval).toBe(false)
    })

    it('honors global permanent grant across sessions', () => {
      const gate = new ToolExecutionGate()
      gate.grant(sessionId, mutatingRequest.toolName, 'always')

      const otherSessionRequest = { ...mutatingRequest, sessionId: 'other-session' }
      expect(gate.evaluate(otherSessionRequest, 'manual').requiresApproval).toBe(false)
    })

    it('revokes grants correctly', () => {
      const gate = new ToolExecutionGate()
      gate.grant(sessionId, mutatingRequest.toolName, 'session')
      expect(gate.evaluate(mutatingRequest, 'manual').requiresApproval).toBe(false)

      gate.revoke(sessionId, mutatingRequest.toolName)
      expect(gate.evaluate(mutatingRequest, 'manual').requiresApproval).toBe(true)
    })
  })
})
