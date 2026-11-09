import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { ipcMain } from 'electron'

export interface BotPersonaRoutine {
  id: string
  name: string
  cronExpression: string
  taskPrompt: string
  targetChannel?: string | null
  enabled: boolean
  lastRunAt?: string | null
}

export type BotIsolationMode = 'direct' | 'docker' | 'sandbox' | 'microvm'

export interface BotPersona {
  id: string
  name: string
  role: string
  avatar: string
  systemPrompt: string
  modelPreference?: string | null
  allowedTools?: string[] | null
  allowedDomains?: string[] | null
  isolationMode: BotIsolationMode
  passiveInspectionEnabled: boolean
  scheduleRoutines?: BotPersonaRoutine[]
  posture?: Record<string, number>
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface BotsIpcDeps {
  zavorthHome?: string
}

export function sanitizeBotId(rawId: string): string {
  let cleaned = String(rawId || '').trim().toLowerCase()
  while (cleaned.startsWith('@')) {
    cleaned = cleaned.slice(1)
  }
  const allowed: string[] = []
  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i]
    const code = char.charCodeAt(0)
    const isAlpha = code >= 97 && code <= 122
    const isDigit = code >= 48 && code <= 57
    const isSpecial = char === '_' || char === '-'
    if (isAlpha || isDigit || isSpecial) {
      allowed.push(char)
    }
  }
  return allowed.join('') || `bot-${Date.now().toString(36)}`
}

export const DEFAULT_SOVEREIGN_BOTS: BotPersona[] = [
  {
    id: 'database-specialist',
    name: 'Database Specialist',
    role: 'Database Performance, SQL & Schema Specialist',
    avatar: 'database',
    systemPrompt:
      'You are an elite database engineer specializing in SQL optimization, indexing strategies, schema modeling, migration planning, and transaction isolation. Verify queries for performance regressions.',
    modelPreference: null,
    allowedTools: ['read_file', 'database_query', 'database_explain'],
    allowedDomains: ['database', 'sql', 'storage'],
    isolationMode: 'direct',
    passiveInspectionEnabled: true,
    scheduleRoutines: [],
    posture: { caution: 0.9, thoroughness: 0.95 },
    metadata: { sovereign: true, origin: 'preset' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'security-specialist',
    name: 'Security Specialist',
    role: 'Code Security & Vulnerability Auditor',
    avatar: 'shield',
    systemPrompt:
      'You are an adversarial security reviewer and vulnerability researcher focused on SAST analysis, credential exposure, privilege escalation, and injection defenses. Zero tolerance for security regressions.',
    modelPreference: null,
    allowedTools: ['read_file', 'grep_search', 'git_diff'],
    allowedDomains: ['security', 'audit', 'crypto'],
    isolationMode: 'direct',
    passiveInspectionEnabled: true,
    scheduleRoutines: [],
    posture: { paranoia: 0.9, skepticism: 0.95 },
    metadata: { sovereign: true, origin: 'preset' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'devops-kubernetes',
    name: 'DevOps & Cloud Architect',
    role: 'Infrastructure, Cloud Architecture & CI/CD',
    avatar: 'cloud',
    systemPrompt:
      'You are a principal cloud and infrastructure architect specializing in Kubernetes, Terraform, Docker containment, CI/CD pipelines, and high availability systems.',
    modelPreference: null,
    allowedTools: ['read_file', 'terminal_exec', 'docker_compose'],
    allowedDomains: ['infra', 'cloud', 'containers'],
    isolationMode: 'docker',
    passiveInspectionEnabled: true,
    scheduleRoutines: [],
    posture: { reproducibility: 0.95, containment: 0.9 },
    metadata: { sovereign: true, origin: 'preset' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'web-navigator',
    name: 'Web Navigator',
    role: 'Web Automation & Scraping Specialist',
    avatar: 'globe',
    systemPrompt:
      'You are an autonomous web automation engineer adept at scraping, headless browser navigation, DOM exploration, and structured data extraction.',
    modelPreference: null,
    allowedTools: ['read_file', 'playwright_browser', 'read_url_content'],
    allowedDomains: ['web', 'scraping', 'automation'],
    isolationMode: 'docker',
    passiveInspectionEnabled: false,
    scheduleRoutines: [],
    posture: { agility: 0.85, stealth: 0.8 },
    metadata: { sovereign: true, origin: 'preset' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
]

export function resolveBotsDirectory(zavorthHome?: string): string {
  const base = zavorthHome ? path.resolve(zavorthHome) : path.join(os.homedir(), '.zavorth')
  return path.join(base, 'bots')
}

export function loadBotsFromDisk(botsDir: string): BotPersona[] {
  try {
    if (!fs.existsSync(botsDir)) {
      fs.mkdirSync(botsDir, { recursive: true })
    }

    const entries = fs.readdirSync(botsDir, { withFileTypes: true })
    const bots: BotPersona[] = []

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const personaPath = path.join(botsDir, entry.name, 'persona.json')
        if (fs.existsSync(personaPath)) {
          try {
            const raw = fs.readFileSync(personaPath, 'utf8')
            const parsed = JSON.parse(raw) as Partial<BotPersona>
            if (parsed && typeof parsed.id === 'string' && typeof parsed.name === 'string' && typeof parsed.systemPrompt === 'string') {
              bots.push({
                id: parsed.id,
                name: parsed.name,
                role: parsed.role || 'Autonomous Specialist',
                avatar: parsed.avatar || 'robot',
                systemPrompt: parsed.systemPrompt,
                modelPreference: parsed.modelPreference ?? null,
                allowedTools: Array.isArray(parsed.allowedTools) ? parsed.allowedTools : null,
                allowedDomains: Array.isArray(parsed.allowedDomains) ? parsed.allowedDomains : null,
                isolationMode: parsed.isolationMode === 'docker' || parsed.isolationMode === 'sandbox' || parsed.isolationMode === 'microvm' ? parsed.isolationMode : 'direct',
                passiveInspectionEnabled: parsed.passiveInspectionEnabled === true,
                scheduleRoutines: Array.isArray(parsed.scheduleRoutines) ? parsed.scheduleRoutines : [],
                posture: parsed.posture && typeof parsed.posture === 'object' ? parsed.posture : { precision: 0.9 },
                metadata: parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : {},
                createdAt: parsed.createdAt || new Date().toISOString(),
                updatedAt: parsed.updatedAt || new Date().toISOString()
              })
            }
          } catch {
            // Skip corrupt entries gracefully
          }
        }
      }
    }

    if (bots.length === 0) {
      for (const preset of DEFAULT_SOVEREIGN_BOTS) {
        saveBotToDisk(botsDir, preset)
        bots.push(preset)
      }
    }

    return bots
  } catch {
    return DEFAULT_SOVEREIGN_BOTS
  }
}

export function saveBotToDisk(botsDir: string, persona: BotPersona): boolean {
  const sanitizedId = sanitizeBotId(persona.id)
  if (!sanitizedId) {
    return false
  }

  const targetDir = path.join(botsDir, sanitizedId)
  fs.mkdirSync(targetDir, { recursive: true })

  const personaPath = path.join(targetDir, 'persona.json')
  const tempPath = path.join(targetDir, `persona.${Date.now()}.tmp`)

  const normalizedPersona: BotPersona = {
    id: sanitizedId,
    name: String(persona.name || sanitizedId).trim(),
    role: String(persona.role || 'Autonomous Specialist').trim(),
    avatar: String(persona.avatar || 'robot').trim(),
    systemPrompt: String(persona.systemPrompt || '').trim(),
    modelPreference: persona.modelPreference ?? null,
    allowedTools: Array.isArray(persona.allowedTools) ? persona.allowedTools : null,
    allowedDomains: Array.isArray(persona.allowedDomains) ? persona.allowedDomains : null,
    isolationMode: persona.isolationMode === 'docker' || persona.isolationMode === 'sandbox' || persona.isolationMode === 'microvm' ? persona.isolationMode : 'direct',
    passiveInspectionEnabled: persona.passiveInspectionEnabled === true,
    scheduleRoutines: Array.isArray(persona.scheduleRoutines) ? persona.scheduleRoutines : [],
    posture: persona.posture && typeof persona.posture === 'object' ? persona.posture : { precision: 0.9 },
    metadata: persona.metadata && typeof persona.metadata === 'object' ? persona.metadata : {},
    createdAt: persona.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }

  try {
    fs.writeFileSync(tempPath, JSON.stringify(normalizedPersona, null, 2), 'utf8')
    fs.renameSync(tempPath, personaPath)
    return true
  } catch {
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath)
      }
    } catch {
      // Ignore cleanup error
    }
    return false
  }
}

export function deleteBotFromDisk(botsDir: string, id: string): boolean {
  const sanitizedId = sanitizeBotId(id)
  if (!sanitizedId) {
    return false
  }

  const targetDir = path.join(botsDir, sanitizedId)
  if (!fs.existsSync(targetDir)) {
    return false
  }

  // Path containment invariant verification: ensure targetDir is strictly inside botsDir
  const relative = path.relative(botsDir, targetDir)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return false
  }

  try {
    fs.rmSync(targetDir, { recursive: true, force: true })
    return true
  } catch {
    return false
  }
}

export function synthesizeBotFromIntent(intent: string, requestedId?: string): BotPersona {
  const text = String(intent || '').trim()
  const lower = text.toLowerCase()
  const tokens = new Set(lower.split(/[^a-z0-9]+/).filter(Boolean))

  let id = requestedId ? sanitizeBotId(requestedId) : ''
  let name = 'Specialist Agent'
  let role = 'Domain-Specific Autonomous Specialist'
  let avatar = 'robot'
  let tools: string[] = ['read_file', 'edit_file', 'write_file', 'run_command']
  let domains: string[] = ['general']
  let isolation: BotIsolationMode = 'direct'
  const posture: Record<string, number> = { precision: 0.9, thoroughness: 0.9 }

  const hasAny = (...candidates: string[]): boolean => {
    return candidates.some(candidate => {
      if (candidate.includes(' ')) {
        return lower.includes(candidate)
      }
      return tokens.has(candidate)
    })
  }

  if (hasAny('database', 'sql', 'postgres', 'postgresql', 'mysql', 'sqlite', 'query', 'indexing')) {
    if (!id) id = 'sql-optimizer'
    name = 'SQL & Database Specialist'
    role = 'Database Optimization, Indexing & Schema Architect'
    avatar = 'database'
    tools = ['read_file', 'database_query', 'database_explain']
    domains = ['database', 'sql']
    posture.caution = 0.95
  } else if (hasAny('security', 'vulnerability', 'audit', 'threat', 'auth', 'cve', 'penetration')) {
    if (!id) id = 'sec-auditor'
    name = 'Security Auditor'
    role = 'Vulnerability Assessment & Threat Modeling'
    avatar = 'shield'
    tools = ['read_file', 'grep_search', 'git_diff']
    domains = ['security', 'audit']
    posture.paranoia = 0.95
  } else if (hasAny('devops', 'k8s', 'kubernetes', 'docker', 'deploy', 'terraform', 'ansible', 'helm')) {
    if (!id) id = 'cloud-devops'
    name = 'Cloud & DevOps Engineer'
    role = 'Containerization, Orchestration & CI/CD Pipelines'
    avatar = 'cloud'
    tools = ['read_file', 'terminal_exec', 'docker_compose']
    domains = ['devops', 'cloud', 'containers']
    isolation = 'docker'
    posture.reproducibility = 0.95
  } else if (hasAny('scraping', 'scrape', 'browser', 'playwright', 'puppeteer', 'web automation', 'crawler')) {
    if (!id) id = 'web-scout'
    name = 'Web Scout & Extractor'
    role = 'Headless Automation, Scraping & Data Extraction'
    avatar = 'globe'
    tools = ['read_file', 'playwright_browser', 'read_url_content']
    domains = ['web', 'automation']
    isolation = 'docker'
    posture.stealth = 0.9
  } else if (hasAny('test', 'tests', 'testing', 'qa', 'e2e', 'coverage', 'cypress', 'vitest', 'jest')) {
    if (!id) id = 'qa-engineer'
    name = 'QA & Test Automation Specialist'
    role = 'Unit, Integration & E2E Test Engineering'
    avatar = 'sparkle'
    tools = ['read_file', 'edit_file', 'run_command']
    domains = ['testing', 'quality']
    posture.coverage = 0.95
  } else if (hasAny('frontend', 'react', 'css', 'ui', 'ux', 'tailwind', 'component', 'styling')) {
    if (!id) id = 'frontend-artisan'
    name = 'Frontend UI/UX Artisan'
    role = 'Modern Component Design & Visual Interaction Specialist'
    avatar = 'sparkle'
    tools = ['read_file', 'edit_file', 'write_file']
    domains = ['frontend', 'ui']
    posture.fidelity = 0.95
  } else {
    if (!id) {
      const words = lower.replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean).slice(0, 3)
      id = words.length > 0 ? words.join('-') : `specialist-${Date.now().toString(36)}`
    }
    const titleWords = id.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    name = `${titleWords} Specialist`
    role = `Custom Specialist: ${text.slice(0, 60)}`
  }

  const systemPrompt = [
    `You are ${name}, a sovereign autonomous agent specialist operating within the Zavorth Agent ecosystem.`,
    `Your primary role: ${role}.`,
    `Mission directive: ${text}`,
    `Operate under isolation mode '${isolation}'. Always prioritize correctness, zero regressions, and clean engineering principles.`
  ].join('\n\n')

  return {
    id,
    name,
    role,
    avatar,
    systemPrompt,
    modelPreference: null,
    allowedTools: tools,
    allowedDomains: domains,
    isolationMode: isolation,
    passiveInspectionEnabled: true,
    scheduleRoutines: [],
    posture,
    metadata: { sovereign: true, intent, synthesizedAt: new Date().toISOString() },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
}

export function registerBotsIpc(deps: BotsIpcDeps = {}): void {
  const botsDir = resolveBotsDirectory(deps.zavorthHome)

  ipcMain.handle('zavorth:bots:list', async () => {
    return loadBotsFromDisk(botsDir)
  })

  ipcMain.handle('zavorth:bots:get', async (_event, rawId: string) => {
    const id = sanitizeBotId(rawId)
    const personaPath = path.join(botsDir, id, 'persona.json')
    if (!fs.existsSync(personaPath)) {
      return null
    }
    try {
      const content = fs.readFileSync(personaPath, 'utf8')
      return JSON.parse(content) as BotPersona
    } catch {
      return null
    }
  })

  ipcMain.handle('zavorth:bots:save', async (_event, personaPayload: unknown) => {
    if (!personaPayload || typeof personaPayload !== 'object') {
      return { ok: false, error: 'Invalid persona payload' }
    }
    const persona = personaPayload as BotPersona
    if (!persona.id || !persona.name || !persona.systemPrompt) {
      return { ok: false, error: 'Missing mandatory fields (id, name, systemPrompt)' }
    }

    const success = saveBotToDisk(botsDir, persona)
    if (success) {
      return { ok: true, persona }
    }
    return { ok: false, error: 'Failed to write persona to disk' }
  })

  ipcMain.handle('zavorth:bots:delete', async (_event, rawId: string) => {
    const success = deleteBotFromDisk(botsDir, rawId)
    return { ok: success, error: success ? undefined : 'Bot persona not found or could not be removed' }
  })

  ipcMain.handle(
    'zavorth:bots:synthesize',
    async (_event, request: { userIntent: string; requestedId?: string }) => {
      if (!request || !request.userIntent) {
        return { ok: false, error: 'User intent is required for synthesis' }
      }
      try {
        const synthesized = synthesizeBotFromIntent(request.userIntent, request.requestedId)
        return { ok: true, persona: synthesized }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )
}
