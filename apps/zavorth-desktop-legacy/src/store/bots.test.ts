import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type BotPersona } from '@/domain/bot/BotPersona'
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
  synthesizeBot,
  exportBotPersona,
  importBotPersona
} from './bots'
import { $previewTabs } from './preview'

function makeBot(overrides: Partial<BotPersona> & { id: string; name: string; role: string; systemPrompt: string }): BotPersona {
  return {
    avatar: 'robot',
    isolationMode: 'direct',
    passiveInspectionEnabled: true,
    scheduleRoutines: [],
    metadata: {},
    createdAt: '2026-10-22T00:00:00Z',
    updatedAt: '2026-10-22T00:00:00Z',
    ...overrides
  }
}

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
      makeBot({
        id: 'database-specialist',
        name: 'Database Specialist',
        role: 'SQL Performance',
        avatar: 'database',
        systemPrompt: 'DB tuning',
        allowedTools: ['database_query']
      }),
      makeBot({
        id: 'security-specialist',
        name: 'Security Specialist',
        role: 'Vulnerability Auditor',
        avatar: 'shield',
        systemPrompt: 'Audit code',
        allowedTools: ['grep_search']
      })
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
      makeBot({
        id: 'devops-bot',
        name: 'DevOps Bot',
        role: 'Kubernetes Specialist',
        avatar: 'cloud',
        systemPrompt: 'Orchestrate clusters',
        isolationMode: 'docker'
      })
    ])

    globalThis.window = {
      zavorthDesktop: {
        bots: {
          list: mockList
        }
      }
    } as unknown as Window & typeof globalThis

    const bots = await loadBots()
    expect(mockList).toHaveBeenCalled()
    expect(bots.length).toBe(1)
    expect(bots[0].id).toBe('devops-bot')
    expect($botsList.get().length).toBe(1)
  })

  it('synthesizes a new bot and updates the store', async () => {
    const mockSynthesize = vi.fn().mockResolvedValue({
      ok: true,
      persona: makeBot({
        id: 'synthesized-bot',
        name: 'Synthesized Bot',
        role: 'Custom Role',
        avatar: 'sparkle',
        systemPrompt: 'Custom prompt'
      })
    })
    const mockSave = vi.fn().mockResolvedValue({ ok: true })

    globalThis.window = {
      zavorthDesktop: {
        bots: {
          synthesize: mockSynthesize,
          save: mockSave
        }
      }
    } as unknown as Window & typeof globalThis

    const result = await synthesizeBot('Analyze rust memory leaks')
    expect(result.ok).toBe(true)
    expect(result.persona?.id).toBe('synthesized-bot')
    expect($activeBotId.get()).toBe('synthesized-bot')
    expect($activeBot.get()?.name).toBe('Synthesized Bot')
    expect($isSynthesizingBot.get()).toBe(false)
  })

  it('saves an existing bot and mutates list', async () => {
    const mockSave = vi.fn().mockResolvedValue({ ok: true })
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          save: mockSave
        }
      }
    } as unknown as Window & typeof globalThis

    $botsList.set([
      makeBot({
        id: 'bot-1',
        name: 'Old Name',
        role: 'Old Role',
        systemPrompt: 'Old prompt'
      })
    ])

    const res = await saveBot(
      makeBot({
        id: 'bot-1',
        name: 'New Name',
        role: 'Updated Role',
        systemPrompt: 'Updated prompt'
      })
    )

    expect(res.ok).toBe(true)
    expect($botsList.get()[0].name).toBe('New Name')
    expect($botsList.get()[0].role).toBe('Updated Role')
  })

  it('deletes a bot and resets active ID', async () => {
    const mockDelete = vi.fn().mockResolvedValue({ ok: true })
    globalThis.window = {
      zavorthDesktop: {
        bots: {
          delete: mockDelete
        }
      }
    } as unknown as Window & typeof globalThis

    $botsList.set([
      makeBot({
        id: 'bot-to-remove',
        name: 'Remove Me',
        role: 'Role',
        avatar: 'trash',
        systemPrompt: 'Prompt'
      })
    ])
    $activeBotId.set('bot-to-remove')

    const res = await deleteBot('bot-to-remove')
    expect(res.ok).toBe(true)
    expect($botsList.get().length).toBe(0)
    expect($activeBotId.get()).toBeNull()
  })

  it('manages modal open/close states', () => {
    openBotForgeModal(
      makeBot({
        id: 'edit-me',
        name: 'Edit Me',
        role: 'Role',
        systemPrompt: 'Prompt'
      })
    )

    expect($botForgeModalOpen.get()).toBe(true)
    expect($editingBot.get()?.id).toBe('edit-me')

    closeBotForgeModal()
    expect($botForgeModalOpen.get()).toBe(false)
    expect($editingBot.get()).toBeNull()
  })

  it('opens bot in Right Rail preview pane', () => {
    $botsList.set([
      makeBot({
        id: 'bot-in-rail',
        name: 'Rail Specialist',
        role: 'Role',
        systemPrompt: 'Prompt'
      })
    ])

    openBotInRail('bot-in-rail')
    expect($activeBotId.get()).toBe('bot-in-rail')
    const tabs = $previewTabs.get()
    expect(tabs.length).toBe(1)
    expect(tabs[0].target.kind).toBe('bot')
    expect(tabs[0].target.label).toBe('Rail Specialist')
    expect(tabs[0].target.botId).toBe('bot-in-rail')
  })

  it('exports bot persona with .zavorth-bot.json filename', async () => {
    const bot = makeBot({
      id: 'export-specialist',
      name: 'Export Specialist',
      role: 'Role',
      systemPrompt: 'System Prompt'
    })

    const res = await exportBotPersona(bot)
    expect(res.ok).toBe(true)
    expect(res.filename).toBe('export-specialist.zavorth-bot.json')
  })

  it('imports valid bot persona and saves to store', async () => {
    const rawBundle = JSON.stringify({
      id: 'imported-bot',
      name: 'Imported Specialist',
      role: 'Auditor',
      systemPrompt: 'Audit code thoroughly.'
    })

    const res = await importBotPersona(rawBundle)
    expect(res.ok).toBe(true)
    expect(res.persona?.id).toBe('imported-bot')
    expect(res.persona?.name).toBe('Imported Specialist')

    const currentList = $botsList.get()
    expect(currentList.some(b => b.id === 'imported-bot')).toBe(true)
    expect($activeBotId.get()).toBe('imported-bot')
  })

  it('rejects invalid json payload when importing', async () => {
    const res = await importBotPersona('not-a-json-string')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('Invalid JSON')
  })
})
