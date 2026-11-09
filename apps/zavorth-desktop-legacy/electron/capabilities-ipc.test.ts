import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it, beforeEach, afterEach } from 'vitest'

import {
  CORE_BUILTIN_TOOLS,
  executeSandboxTest,
  loadCapabilitiesOverrides,
  resolveCapabilitiesOverridePath,
  saveCapabilitiesOverride,
  synthesizeNewSkill
} from './capabilities-ipc'

describe('capabilities-ipc', () => {
  let tempDir: string
  let overrideFile: string

  beforeEach(() => {
    tempDir = path.join(os.tmpdir(), `zavorth-cap-test-${Date.now()}-${Math.random().toString(36).slice(2)}`)
    fs.mkdirSync(tempDir, { recursive: true })
    overrideFile = path.join(tempDir, 'capabilities-overrides.json')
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

  describe('resolveCapabilitiesOverridePath', () => {
    it('resolves overrides file inside provided home root', () => {
      const p = resolveCapabilitiesOverridePath('C:\\test-zavorth')
      expect(p).toBe(path.resolve('C:\\test-zavorth\\capabilities-overrides.json'))
    })
  })

  describe('overrides persistence', () => {
    it('saves and reads capability enable overrides', () => {
      const saved = saveCapabilitiesOverride(overrideFile, 'tool:read_file', false)
      expect(saved).toBe(true)

      const loaded = loadCapabilitiesOverrides(overrideFile)
      expect(loaded['tool:read_file']).toBe(false)

      saveCapabilitiesOverride(overrideFile, 'tool:read_file', true)
      const reloaded = loadCapabilitiesOverrides(overrideFile)
      expect(reloaded['tool:read_file']).toBe(true)
    })
  })

  describe('executeSandboxTest', () => {
    it('executes a successful dry-run sandbox test with valid parameters', () => {
      const res = executeSandboxTest('tool:read_file', { Path: 'c:/test/file.ts' })
      expect(res.ok).toBe(true)
      expect(res.durationMs).toBeGreaterThan(0)
      expect(res.output).toBeDefined()
    })

    it('rejects execution when required parameters are missing', () => {
      const res = executeSandboxTest('tool:read_file', {})
      expect(res.ok).toBe(false)
      expect(res.error).toContain('Path')
    })
  })

  describe('synthesizeNewSkill', () => {
    it('creates a new SKILL.md file with yaml frontmatter', () => {
      const res = synthesizeNewSkill(
        tempDir,
        'cloud-deployer',
        'Deploys apps to AWS ECS',
        'Run aws ecs update-service command'
      )
      expect(res.ok).toBe(true)
      expect(res.path).toBeDefined()
      expect(fs.existsSync(res.path!)).toBe(true)

      const content = fs.readFileSync(res.path!, 'utf8')
      expect(content).toContain('name: cloud-deployer')
      expect(content).toContain('Deploys apps to AWS ECS')
      expect(content).toContain('Run aws ecs update-service command')
    })

    it('fails gracefully on invalid skill name', () => {
      const res = synthesizeNewSkill(tempDir, '!!!', 'desc', 'inst')
      expect(res.ok).toBe(false)
    })
  })

  describe('builtin tools definitions', () => {
    it('contains essential core tools with valid parameters', () => {
      expect(CORE_BUILTIN_TOOLS.length).toBeGreaterThan(5)
      const readFile = CORE_BUILTIN_TOOLS.find(t => t.id === 'tool:read_file')
      expect(readFile).toBeDefined()
      expect(readFile?.parameters.some(p => p.name === 'Path')).toBe(true)
    })
  })
})
