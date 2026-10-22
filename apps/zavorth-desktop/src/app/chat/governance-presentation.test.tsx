import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

import type { SessionCheckpoint, ToolApprovalRequest } from '@/domain/session'
import { ToolApprovalCard } from './tool-approval-card'
import { CheckpointBadge } from './checkpoint-badge'

vi.mock('@/i18n', () => ({
  useI18n: () => ({
    t: {
      governance: {
        toolApproval: {
          authorizationRequired: 'Authorization Required',
          allowOnce: 'Allow Once',
          allowSession: 'Allow for Session',
          alwaysAllow: 'Always Allow',
          deny: 'Deny',
          commandPreview: 'Command Preview',
          stateModifyingWarning: 'This action performs state modifications.',
          permanentNotice: 'Permanent policy rule will be stored.'
        },
        checkpoint: {
          restoreCheckpoint: 'Restore Checkpoint',
          restoreConfirm: 'Revert session turn back to this snapshot?',
          checkpointSaved: 'Session Turn Checkpoint Captured',
          rollbackSuccess: 'Successfully rolled back to checkpoint snapshot.',
          turnLabel: 'Turn',
          viewDiff: 'View Changes'
        }
      }
    }
  })
}))

describe('Governance Presentation Components', () => {
  it('renders ToolApprovalCard and dispatches decisions', () => {
    const onDecision = vi.fn()
    const request: ToolApprovalRequest = {
      id: 'req-test-ui',
      sessionId: 'sess-ui',
      toolName: 'execute_command',
      command: 'git status',
      description: 'Check git repository status',
      args: {},
      requestedAt: Date.now(),
      allowPermanent: true
    }

    render(<ToolApprovalCard request={request} onDecision={onDecision} />)

    expect(screen.getByText('Authorization Required')).toBeDefined()
    expect(screen.getByText('Check git repository status')).toBeDefined()
    expect(screen.getByText('git status')).toBeDefined()

    fireEvent.click(screen.getByText('Allow for Session'))
    expect(onDecision).toHaveBeenCalledWith('session')

    fireEvent.click(screen.getByText('Deny'))
    expect(onDecision).toHaveBeenCalledWith('deny')
  })

  it('renders CheckpointBadge with confirmation step', () => {
    const onRestore = vi.fn()
    const checkpoint: SessionCheckpoint = {
      id: 'cp-badge-test',
      sessionId: 'sess-ui',
      turnIndex: 2,
      turnId: 'turn-2',
      createdAt: Date.now(),
      summary: 'Before file save',
      messageIds: ['m1', 'm2']
    }

    render(<CheckpointBadge checkpoint={checkpoint} onRestore={onRestore} />)

    expect(screen.getByText('Turn #3')).toBeDefined()
    expect(screen.getByText('Before file save')).toBeDefined()

    const button = screen.getByText('Restore Checkpoint')
    fireEvent.click(button)

    expect(onRestore).not.toHaveBeenCalled()
    expect(screen.getByText('Restore Checkpoint?')).toBeDefined()

    fireEvent.click(screen.getByText('Restore Checkpoint?'))
    expect(onRestore).toHaveBeenCalledWith(checkpoint)
  })
})
