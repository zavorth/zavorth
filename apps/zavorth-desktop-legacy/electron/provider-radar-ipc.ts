import { ipcMain } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'

export type ProviderHealthStatus = 'optimal' | 'moderate' | 'slow' | 'offline'

export interface ProviderLatencyMetric {
  providerId: string
  providerName: string
  endpointUrl: string
  latencyMs: number
  estimatedTtftMs: number
  status: ProviderHealthStatus
  httpStatus?: number
  lastProbedAt: string
  error?: string
}

export interface ModelFolder {
  id: string
  name: string
  description?: string
  icon?: string
  color?: string
  modelIds: string[]
  order: number
  isDefault?: boolean
  createdAt: string
  updatedAt: string
}

export interface ProviderRadarIpcOptions {
  zavorthHome?: string
  foldersPath?: string
}

const DEFAULT_SMART_FOLDERS: ModelFolder[] = [
  {
    id: 'fast-editing',
    name: 'Fast & Coding',
    description: 'Ultra-low latency models for fast code edits and quick turns',
    icon: 'zap',
    color: 'amber',
    modelIds: ['claude-3-5-haiku', 'gpt-4o-mini', 'gemini-2.0-flash', 'deepseek-chat'],
    order: 1,
    isDefault: true,
    createdAt: '2026-10-22T00:00:00.000Z',
    updatedAt: '2026-10-22T00:00:00.000Z'
  },
  {
    id: 'deep-reasoning',
    name: 'Deep Reasoning',
    description: 'High-capability reasoning models for architectural analysis and heavy thinking',
    icon: 'flame',
    color: 'indigo',
    modelIds: ['deepseek-r1', 'o1', 'o3-mini', 'claude-3-7-sonnet'],
    order: 2,
    isDefault: true,
    createdAt: '2026-10-22T00:00:00.000Z',
    updatedAt: '2026-10-22T00:00:00.000Z'
  },
  {
    id: 'local-offline',
    name: 'Local & Offline',
    description: 'Zero-cost offline models running privately on Ollama or LM Studio',
    icon: 'server',
    color: 'emerald',
    modelIds: ['ollama/llama-3.3', 'ollama/deepseek-r1', 'lmstudio/qwen-2.5'],
    order: 3,
    isDefault: true,
    createdAt: '2026-10-22T00:00:00.000Z',
    updatedAt: '2026-10-22T00:00:00.000Z'
  },
  {
    id: 'general-assistants',
    name: 'General Assistants',
    description: 'Versatile foundation models for comprehensive agentic workflows',
    icon: 'sparkle',
    color: 'sky',
    modelIds: ['gpt-4o', 'claude-3-5-sonnet', 'gemini-2.5-pro'],
    order: 4,
    isDefault: true,
    createdAt: '2026-10-22T00:00:00.000Z',
    updatedAt: '2026-10-22T00:00:00.000Z'
  }
]

const KNOWN_ENDPOINTS: Record<string, { name: string; url: string }> = {
  openai: { name: 'OpenAI', url: 'https://api.openai.com/v1/models' },
  anthropic: { name: 'Anthropic', url: 'https://api.anthropic.com' },
  google: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com' },
  deepseek: { name: 'DeepSeek', url: 'https://api.deepseek.com' },
  groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/models' },
  mistral: { name: 'Mistral AI', url: 'https://api.mistral.ai/v1/models' },
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/models' },
  ollama: { name: 'Ollama (Local)', url: 'http://127.0.0.1:11434/api/tags' },
  lmstudio: { name: 'LM Studio (Local)', url: 'http://127.0.0.1:1234/v1/models' }
}

function resolveFoldersPath(storageDir: string, options?: ProviderRadarIpcOptions): string {
  if (options?.foldersPath) {
    return options.foldersPath
  }
  const projectCandidates = [
    path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'model-folders.json'),
    path.resolve(process.cwd(), '..', '..', 'data', 'operational-memory', 'selfconfig', 'model-folders.json')
  ]
  for (const candidate of projectCandidates) {
    if (fs.existsSync(candidate) || fs.existsSync(path.dirname(candidate))) {
      return candidate
    }
  }
  return path.join(storageDir, 'selfconfig', 'model-folders.json')
}

export class ProviderRadarDirectory {
  private static cachedMetrics: Map<string, ProviderLatencyMetric> = new Map()
  private static folders: Map<string, ModelFolder> = new Map()
  private static foldersFilePath = ''
  private static initialized = false

  public static initialize(options?: ProviderRadarIpcOptions, storageDir?: string): void {
    const dir = storageDir ?? path.join(os.homedir(), '.zavorth')
    this.foldersFilePath = resolveFoldersPath(dir, options)
    this.loadFolders()
    this.initialized = true
  }

  public static getMetrics(): ProviderLatencyMetric[] {
    return Array.from(this.cachedMetrics.values())
  }

  public static setMetric(metric: ProviderLatencyMetric): void {
    this.cachedMetrics.set(metric.providerId.toLowerCase().trim(), metric)
  }

  public static getFolders(): ModelFolder[] {
    if (!this.initialized) this.initialize()
    return Array.from(this.folders.values()).sort((a, b) => a.order - b.order)
  }

  public static saveFolder(folder: ModelFolder): void {
    this.folders.set(folder.id.toLowerCase().trim(), folder)
    this.persistFolders()
  }

  public static deleteFolder(id: string): boolean {
    const key = id.toLowerCase().trim()
    if (this.folders.delete(key)) {
      this.persistFolders()
      return true
    }
    return false
  }

  private static loadFolders(): void {
    try {
      if (this.foldersFilePath && fs.existsSync(this.foldersFilePath)) {
        const raw = fs.readFileSync(this.foldersFilePath, 'utf8')
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.folders.clear()
          for (const f of parsed) {
            if (f && typeof f.id === 'string' && typeof f.name === 'string') {
              this.folders.set(f.id.toLowerCase().trim(), {
                id: f.id,
                name: f.name,
                description: f.description,
                icon: f.icon || 'folder',
                color: f.color || 'emerald',
                modelIds: Array.isArray(f.modelIds) ? f.modelIds : [],
                order: typeof f.order === 'number' ? f.order : 0,
                isDefault: Boolean(f.isDefault),
                createdAt: f.createdAt || new Date().toISOString(),
                updatedAt: f.updatedAt || new Date().toISOString()
              })
            }
          }
          return
        }
      }
    } catch {
      // Non-fatal
    }

    // Default smart folders seed
    this.folders.clear()
    for (const f of DEFAULT_SMART_FOLDERS) {
      this.folders.set(f.id, { ...f })
    }
    this.persistFolders()
  }

  private static persistFolders(): void {
    if (!this.foldersFilePath) return
    try {
      fs.mkdirSync(path.dirname(this.foldersFilePath), { recursive: true })
      const list = Array.from(this.folders.values())
      fs.writeFileSync(this.foldersFilePath, JSON.stringify(list, null, 2), 'utf8')
    } catch {
      // Non-fatal write error
    }
  }

  public static async probeEndpoint(
    providerId: string,
    timeoutMs = 4000
  ): Promise<ProviderLatencyMetric> {
    const key = providerId.toLowerCase().trim()
    const known = KNOWN_ENDPOINTS[key]
    const endpointUrl = known?.url ?? `https://${key}.api.zavorth.internal`
    const providerName = known?.name ?? providerId

    const startTime = Date.now()
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)

      const res = await fetch(endpointUrl, {
        method: 'HEAD',
        signal: controller.signal
      }).catch(async () => {
        return fetch(endpointUrl, {
          method: 'GET',
          signal: controller.signal
        })
      })

      clearTimeout(timer)
      const endTime = Date.now()
      const latencyMs = Math.max(1, endTime - startTime)
      const estimatedTtftMs = Math.round(latencyMs * 1.35)

      let status: ProviderHealthStatus = 'optimal'
      if (!res.ok && res.status >= 500) {
        status = 'offline'
      } else if (latencyMs > 800) {
        status = 'slow'
      } else if (latencyMs > 250) {
        status = 'moderate'
      }

      const metric: ProviderLatencyMetric = {
        providerId: key,
        providerName,
        endpointUrl,
        latencyMs,
        estimatedTtftMs,
        status,
        httpStatus: res.status,
        lastProbedAt: new Date().toISOString()
      }

      this.setMetric(metric)
      return metric
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err)
      const metric: ProviderLatencyMetric = {
        providerId: key,
        providerName,
        endpointUrl,
        latencyMs: -1,
        estimatedTtftMs: -1,
        status: 'offline',
        lastProbedAt: new Date().toISOString(),
        error: errorMsg
      }
      this.setMetric(metric)
      return metric
    }
  }
}

export function registerProviderRadarIpc(options: ProviderRadarIpcOptions = {}): void {
  const homeDir = options.zavorthHome ?? path.join(os.homedir(), '.zavorth')

  ProviderRadarDirectory.initialize(options, homeDir)

  // 1. Probe a specific provider
  ipcMain.handle(
    'zavorth:radar:probe-provider',
    async (
      _event,
      payload: { providerId: string; timeoutMs?: number }
    ): Promise<{ ok: boolean; metric?: ProviderLatencyMetric; error?: string }> => {
      try {
        if (!payload?.providerId) {
          return { ok: false, error: 'providerId is required' }
        }
        const metric = await ProviderRadarDirectory.probeEndpoint(payload.providerId, payload.timeoutMs)
        return { ok: true, metric }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 2. Get cached snapshots
  ipcMain.handle(
    'zavorth:radar:get-snapshots',
    async (): Promise<{ ok: boolean; metrics: ProviderLatencyMetric[] }> => {
      return { ok: true, metrics: ProviderRadarDirectory.getMetrics() }
    }
  )

  // 3. Probe all known providers
  ipcMain.handle(
    'zavorth:radar:probe-all',
    async (
      _event,
      payload?: { providerIds?: string[]; timeoutMs?: number }
    ): Promise<{ ok: boolean; metrics: ProviderLatencyMetric[] }> => {
      const targets = payload?.providerIds || Object.keys(KNOWN_ENDPOINTS)
      const promises = targets.map(id => ProviderRadarDirectory.probeEndpoint(id, payload?.timeoutMs))
      const results = await Promise.allSettled(promises)
      const metrics: ProviderLatencyMetric[] = []
      for (const res of results) {
        if (res.status === 'fulfilled') {
          metrics.push(res.value)
        }
      }
      return { ok: true, metrics }
    }
  )

  // 4. Model Folders: List
  ipcMain.handle(
    'zavorth:model-folders:list',
    async (): Promise<{ ok: boolean; folders: ModelFolder[] }> => {
      return { ok: true, folders: ProviderRadarDirectory.getFolders() }
    }
  )

  // 5. Model Folders: Save / Create
  ipcMain.handle(
    'zavorth:model-folders:save',
    async (
      _event,
      payload: { folder: Partial<ModelFolder> & { name: string } }
    ): Promise<{ ok: boolean; folder?: ModelFolder; error?: string }> => {
      try {
        if (!payload?.folder?.name?.trim()) {
          return { ok: false, error: 'Folder name is required' }
        }

        const id = (payload.folder.id || payload.folder.name.toLowerCase().replace(/[^a-z0-9_-]/g, '-')).trim()
        const existing = ProviderRadarDirectory.getFolders().find(f => f.id === id)
        const now = new Date().toISOString()

        const folder: ModelFolder = {
          id,
          name: payload.folder.name.trim(),
          description: payload.folder.description?.trim(),
          icon: payload.folder.icon || 'folder',
          color: payload.folder.color || 'emerald',
          modelIds: Array.isArray(payload.folder.modelIds)
            ? Array.from(new Set(payload.folder.modelIds.map(m => m.trim().toLowerCase())))
            : (existing?.modelIds ?? []),
          order: typeof payload.folder.order === 'number' ? payload.folder.order : (existing?.order ?? 0),
          isDefault: Boolean(payload.folder.isDefault ?? existing?.isDefault),
          createdAt: existing?.createdAt || now,
          updatedAt: now
        }

        ProviderRadarDirectory.saveFolder(folder)
        return { ok: true, folder }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 6. Model Folders: Delete
  ipcMain.handle(
    'zavorth:model-folders:delete',
    async (
      _event,
      payload: { id: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        if (!payload?.id) {
          return { ok: false, error: 'Folder id is required' }
        }
        const deleted = ProviderRadarDirectory.deleteFolder(payload.id)
        return { ok: deleted }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 7. Model Folders: Assign Model
  ipcMain.handle(
    'zavorth:model-folders:assign-model',
    async (
      _event,
      payload: { folderId: string; modelId: string }
    ): Promise<{ ok: boolean; folder?: ModelFolder; error?: string }> => {
      try {
        const folder = ProviderRadarDirectory.getFolders().find(f => f.id === payload?.folderId)
        if (!folder) {
          return { ok: false, error: `Folder ${payload?.folderId} not found` }
        }
        const modelId = payload.modelId.trim().toLowerCase()
        if (!folder.modelIds.includes(modelId)) {
          const updated: ModelFolder = {
            ...folder,
            modelIds: [...folder.modelIds, modelId],
            updatedAt: new Date().toISOString()
          }
          ProviderRadarDirectory.saveFolder(updated)
          return { ok: true, folder: updated }
        }
        return { ok: true, folder }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 8. Model Folders: Unassign Model
  ipcMain.handle(
    'zavorth:model-folders:unassign-model',
    async (
      _event,
      payload: { folderId: string; modelId: string }
    ): Promise<{ ok: boolean; folder?: ModelFolder; error?: string }> => {
      try {
        const folder = ProviderRadarDirectory.getFolders().find(f => f.id === payload?.folderId)
        if (!folder) {
          return { ok: false, error: `Folder ${payload?.folderId} not found` }
        }
        const modelId = payload.modelId.trim().toLowerCase()
        const updated: ModelFolder = {
          ...folder,
          modelIds: folder.modelIds.filter(m => m !== modelId),
          updatedAt: new Date().toISOString()
        }
        ProviderRadarDirectory.saveFolder(updated)
        return { ok: true, folder: updated }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )
}
