import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it, beforeEach, afterEach } from 'vitest'

import {
  DEFAULT_SOVEREIGN_BOTS,
  deleteBotFromDisk,
  loadBotsFromDisk,
  resolveBotsDirectory,
  sanitizeBotId,
  saveBotToDisk,
  synthesizeBotFromIntent,
  type BotPersona
} from './bots-ipc'

describe('bots-ipc', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = path.join(os.tmpdir(), `zavorth-bots-test-${Date.now()}-${Math.random().toString(36).slice(2)}`)
    fs.mkdirSync(tempDir, { recursive: true })
  })

  afterEach(() => {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true })
      }
    } catch {
      // Ignore
    }
  })

  describe('sanitizeBotId', () => {
    it('removes leading @ and invalid characters', () => {
      expect(sanitizeBotId('@My_Bot-123!')).toBe('my_bot-123')
      expect(sanitizeBotId('@@devops.k8s')).toBe('devopsk8s')
    })

    it('falls back to generated id on empty input', () => {
      const id = sanitizeBotId('!!!')
      expect(id).toMatch(/^bot-[a-z0-9]+$/)
    })
  })

  describe('resolveBotsDirectory', () => {
    it('resolves bots folder inside provided home', () => {
      const botsDir = resolveBotsDirectory('C:\\mock-zavorth')
      expect(botsDir).toBe(path.resolve('C:\\mock-zavorth\\bots'))
    })
  })

  describe('saveBotToDisk & loadBotsFromDisk', () => {
    it('seeds defaults when directory is empty', () => {
      const bots = loadBotsFromDisk(tempDir)
      expect(bots.length).toBe(DEFAULT_SOVEREIGN_BOTS.length)
      expect(bots.some(b => b.id === 'database-specialist')).toBe(true)
    })

    it('persists a custom bot and loads it', () => {
      const custom: BotPersona = {
        id: 'code-reviewer',
        name: 'Code Reviewer',
        role: 'Senior Staff Code Reviewer',
        avatar: 'robot',
        systemPrompt: 'Review PRs with extreme rigor.',
        modelPreference: null,
        allowedTools: ['read_file', 'git_diff'],
        allowedDomains: ['code'],
        isolationMode: 'direct',
        passiveInspectionEnabled: true,
        scheduleRoutines: [],
        posture: { rigor: 1.0 },
        metadata: {},
        createdAt: '2026-10-22T00:00:00.000Z',
        updatedAt: '2026-10-22T00:00:00.000Z'
      }

      const saved = saveBotToDisk(tempDir, custom)
      expect(saved).toBe(true)

      const bots = loadBotsFromDisk(tempDir)
      const found = bots.find(b => b.id === 'code-reviewer')
      expect(found).toBeDefined()
      expect(found?.name).toBe('Code Reviewer')
      expect(found?.allowedTools).toContain('git_diff')
    })
  })

  describe('deleteBotFromDisk', () => {
    it('deletes an existing bot folder safely', () => {
      const custom: BotPersona = {
        id: 'temp-bot',
        name: 'Temp Bot',
        role: 'Temporary',
        avatar: 'sparkle',
        systemPrompt: 'Temporary bot.',
        isolationMode: 'direct',
        passiveInspectionEnabled: false,
        createdAt: '2026-10-22T00:00:00.000Z',
        updatedAt: '2026-10-22T00:00:00.000Z'
      }

      saveBotToDisk(tempDir, custom)
      expect(fs.existsSync(path.join(tempDir, 'temp-bot', 'persona.json'))).toBe(true)

      const deleted = deleteBotFromDisk(tempDir, 'temp-bot')
      expect(deleted).toBe(true)
      expect(fs.existsSync(path.join(tempDir, 'temp-bot'))).toBe(false)
    })

    it('refuses path traversal attempts', () => {
      const deleted = deleteBotFromDisk(tempDir, '../../etc')
      // Sanitizer strips slashes and dots, so it either won't match or won't escape
      expect(deleted).toBe(false)
    })
  })

  describe('synthesizeBotFromIntent', () => {
    it('synthesizes SQL database specialist from database keywords', () => {
      const bot = synthesizeBotFromIntent('I need a bot to optimize postgres queries and analyze indexes')
      expect(bot.avatar).toBe('database')
      expect(bot.allowedTools).toContain('database_query')
      expect(bot.systemPrompt).toContain('postgres queries')
    })

    it('synthesizes security specialist from security keywords', () => {
      const bot = synthesizeBotFromIntent('Find CVEs and security vulnerabilities in the codebase')
      expect(bot.avatar).toBe('shield')
      expect(bot.allowedTools).toContain('grep_search')
      expect(bot.posture?.paranoia).toBe(0.95)
    })

    it('synthesizes devops engineer from kubernetes keywords', () => {
      const bot = synthesizeBotFromIntent('Help manage kubernetes manifests and docker compose files')
      expect(bot.avatar).toBe('cloud')
      expect(bot.isolationMode).toBe('docker')
    })

    it('synthesizes custom domain specialist when intent is novel', () => {
      const bot = synthesizeBotFromIntent('Build a specialized compiler for quantum circuit diagrams', 'quantum-circuit-expert')
      expect(bot.id).toBe('quantum-circuit-expert')
      expect(bot.name).toBe('Quantum Circuit Expert Specialist')
      expect(bot.systemPrompt).toContain('quantum circuit diagrams')
    })
  })
})
