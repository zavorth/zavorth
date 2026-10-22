import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  $activeBot,
  $activeBotId,
  $botFilterQuery,
  $botForgeModalOpen,
  $botsList,
  $editingBot,
  $filteredBots,
  $isSynthesizingBot,
  closeBotForgeModal,
  deleteBot,
  loadBots,
  openBotForgeModal,
  openBotInRail,
  saveBot,
  synthesizeBot
} from './bots'
import { $previewTabs } from './preview'

describe('bots store', () => {
  const originalWindow = globalThis.window

  beforeEach(() => {
    $botsList.set([])
    $activeBotId.set(null)
    $isSynthesizingBot.set(false)
    $botForgeModalOpen.set(false)
    $editingBot.set(null)
    $botFilterQuery.set('')
    $previewTabs.set([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    globalThis.window = originalWindow
  })

  it('filters bots by search query', () => {
    $botsList.set([
      {
        id: 'database-specialist',
        name: 'Database Specialist',
        role: 'SQL Performance',
        avatar: 'database',
        systemPrompt: 'DB tuning',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        allowedTools: ['database_query'],
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      },
      {
        id: 'security-specialist',
        name: 'Security Specialist',
        role: 'Vulnerability Auditor',
        avatar: 'shield',
        systemPrompt: 'Audit code',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        allowedTools: ['grep_search'],
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    ])

    expect($filteredBots.get().length).toBe(2)

    $botFilterQuery.set('sql')
    expect($filteredBots.get().length).toBe(1)
    expect($filteredBots.get()[0].id).toBe('database-specialist')

    $botFilterQuery.set('grep')
    expect($filteredBots.get().length).toBe(1)
    expect($filteredBots.get()[0].id).toBe('security-specialist')

    $botFilterQuery.set('')
    expect($filteredBots.get().length).toBe(2)
  })

  it('loads bots through IPC when window.zavorthDesktop is available', async () => {
    const mockList = vi.fn().mockResolvedValue([
      {
        id: 'devops-bot',
        name: 'DevOps Bot',
        role: 'Kubernetes Specialist',
        avatar: 'cloud',
        systemPrompt: 'Orchestrate clusters',
        isolationMode: 'docker',
        passiveInspectionEnabled: true,
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    ])

    // @ts-expect-error Mock window desktop bridge
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          list: mockList
        }
      }
    }

    const bots = await loadBots()
    expect(mockList).toHaveBeenCalled()
    expect(bots.length).toBe(1)
    expect(bots[0].id).toBe('devops-bot')
    expect($botsList.get().length).toBe(1)
  })

  it('synthesizes a new bot and updates the store', async () => {
    const mockSynthesize = vi.fn().mockResolvedValue({
      ok: true,
      persona: {
        id: 'synthesized-bot',
        name: 'Synthesized Bot',
        role: 'Custom Role',
        avatar: 'sparkle',
        systemPrompt: 'Custom prompt',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    })
    const mockSave = vi.fn().mockResolvedValue({ ok: true })

    // @ts-expect-error Mock window desktop bridge
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          synthesize: mockSynthesize,
          save: mockSave
        }
      }
    }

    const result = await synthesizeBot('Analyze rust memory leaks')
    expect(result.ok).toBe(true)
    expect(result.persona?.id).toBe('synthesized-bot')
    expect($activeBotId.get()).toBe('synthesized-bot')
    expect($activeBot.get()?.name).toBe('Synthesized Bot')
    expect($isSynthesizingBot.get()).toBe(false)
  })

  it('saves an existing bot and mutates list', async () => {
    const mockSave = vi.fn().mockResolvedValue({ ok: true })
    // @ts-expect-error Mock window desktop bridge
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          save: mockSave
        }
      }
    }

    $botsList.set([
      {
        id: 'bot-1',
        name: 'Old Name',
        role: 'Old Role',
        avatar: 'robot',
        systemPrompt: 'Old prompt',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    ])

    const res = await saveBot({
      id: 'bot-1',
      name: 'New Name',
      role: 'Updated Role',
      avatar: 'robot',
      systemPrompt: 'Updated prompt',
      isolationMode: 'direct',
      passiveInspectionEnabled: true,
      createdAt: '2026-10-22T00:00:00Z',
      updatedAt: '2026-10-22T00:00:00Z'
    })

    expect(res.ok).toBe(true)
    expect($botsList.get()[0].name).toBe('New Name')
    expect($botsList.get()[0].role).toBe('Updated Role')
  })

  it('deletes a bot and resets active ID', async () => {
    const mockDelete = vi.fn().mockResolvedValue({ ok: true })
    // @ts-expect-error Mock window desktop bridge
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          delete: mockDelete
        }
      }
    }

    $botsList.set([
      {
        id: 'bot-to-remove',
        name: 'Remove Me',
        role: 'Role',
        avatar: 'trash',
        systemPrompt: 'Prompt',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    ])
    $activeBotId.set('bot-to-remove')

    const res = await deleteBot('bot-to-remove')
    expect(res.ok).toBe(true)
    expect($botsList.get().length).toBe(0)
    expect($activeBotId.get()).toBeNull()
  })

  it('manages modal open/close states', () => {
    openBotForgeModal({
      id: 'edit-me',
      name: 'Edit Me',
      role: 'Role',
      avatar: 'robot',
      systemPrompt: 'Prompt',
      isolationMode: 'direct',
      passiveInspectionEnabled: true,
      createdAt: '2026-10-22T00:00:00Z',
      updatedAt: '2026-10-22T00:00:00Z'
    })

    expect($botForgeModalOpen.get()).toBe(true)
    expect($editingBot.get()?.id).toBe('edit-me')

    closeBotForgeModal()
    expect($botForgeModalOpen.get()).toBe(false)
    expect($editingBot.get()).toBeNull()
  })

  it('opens bot in Right Rail preview pane', () => {
    $botsList.set([
      {
        id: 'bot-in-rail',
        name: 'Rail Specialist',
        role: 'Role',
        avatar: 'robot',
        systemPrompt: 'Prompt',
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z'
      }
    ])

    openBotInRail('bot-in-rail')
    expect($activeBotId.get()).toBe('bot-in-rail')
    const tabs = $previewTabs.get()
    expect(tabs.length).toBe(1)
    expect(tabs[0].target.kind).toBe('bot')
    expect(tabs[0].target.label).toBe('Rail Specialist')
    expect(tabs[0].target.botId).toBe('bot-in-rail')
  })
})
