/**
 * Browser Preview Shim for Zavorth Desktop.
 *
 * When the desktop renderer is loaded directly in a browser (Playwright, web preview,
 * dev testing outside of the Electron wrapper), this shim safely injects an in-memory
 * mock bridge so the application boots into its real functional UI rather than failing
 * with the "Desktop IPC bridge is unavailable" error overlay.
 */

if (typeof globalThis !== 'undefined' && !(globalThis as any).process) {
  (globalThis as any).process = {
    env: { NODE_ENV: 'development' },
    platform: 'win32',
    versions: { node: '22.0.0', chrome: '120.0.0', electron: '30.0.0' },
    cwd: () => 'C:\\DEV WORKSPACE'
  }
}

if (typeof globalThis !== 'undefined' && !(globalThis as any).Buffer) {
  (globalThis as any).Buffer = {
    isBuffer: (val: any) => val instanceof Uint8Array,
    from: (val: any) => (typeof val === 'string' ? new TextEncoder().encode(val) : new Uint8Array(val)),
    alloc: (size: number) => new Uint8Array(size),
    concat: (list: Uint8Array[]) => {
      const totalLen = list.reduce((acc, curr) => acc + curr.length, 0)
      const res = new Uint8Array(totalLen)
      let offset = 0
      for (const item of list) {
        res.set(item, offset)
        offset += item.length
      }
      return res
    }
  }
}

if (typeof window !== 'undefined') {
  try {
    const isOnboarding = window.location.hash.includes('onboarding') || window.location.search.includes('onboarding')
    if (isOnboarding) {
      window.localStorage.setItem('zavorth.onboarding.completed.v1', '0')
      window.localStorage.setItem('zavorth.onboarding.lifecycle_phase.v1', 'guided')
    } else {
      window.localStorage.setItem('zavorth.onboarding.completed.v1', '1')
      window.localStorage.setItem('zavorth.onboarding.lifecycle_phase.v1', 'done')
    }
    window.localStorage.setItem('zavorth.theme.active_mode', 'dark')
    window.localStorage.setItem('zavorth.theme.boot_color_scheme', 'dark')
    window.localStorage.setItem('zavorth-boot-color-scheme', 'dark')
    document.documentElement.classList.add('dark')
  } catch {}

  const completeBoot = async () => {
    try {
      const { setGatewayState } = await import('../store/session')
      setGatewayState('open')
      const { applyDesktopBootProgress } = await import('../store/boot')
      applyDesktopBootProgress({
        phase: 'ready',
        progress: 100,
        running: false,
        error: null,
        retryable: false,
        fakeMode: false,
        message: 'Ready',
        timestamp: Date.now()
      })
      const { $desktopOnboarding } = await import('../store/onboarding')
      $desktopOnboarding.set({
        ...$desktopOnboarding.get(),
        configured: true,
        freeTierReady: false
      })
    } catch {}
  }
  setTimeout(completeBoot, 50)
  setTimeout(completeBoot, 400)
  setTimeout(completeBoot, 1200)
}

if (typeof window !== 'undefined' && !window.zavorthDesktop) {
  const dummyUnsubscribe = () => () => {}

  const defaultProfiles = [
    { name: 'default', display_name: 'Default Profile', is_default: true }
  ]

  const rawBridge: Record<string, any> = {
    glassSupported: false,
    translucencySupported: false,
    getAccentColor: async () => '#0078D4',
    onAccentColorChanged: () => () => {},
    localModelsEnabled: true,
    guestOnboardingEnabled: typeof window !== 'undefined' && (window.location.hash.includes('onboarding') || window.location.search.includes('onboarding')),
    skipIntro: true,

    // Theme sync must return void/undefined so React useEffect(() => syncNativeTheme()) doesn't get a Promise
    setNativeTheme: () => {},

    getConnection: async () => ({
      connectionId: 'local',
      profile: 'default',
      platform: 'windows',
      ready: true,
      url: 'ws://127.0.0.1:5174/mock-gateway',
      token: 'preview-token',
      registryScoped: false
    }),
    getConnectionFor: async () => ({
      connectionId: 'local',
      profile: 'default',
      platform: 'windows',
      ready: true,
      url: 'ws://127.0.0.1:5174/mock-gateway',
      token: 'preview-token',
      registryScoped: false
    }),
    getProfileRoutes: async () => [],
    connections: {
      list: async () => ({ connections: [] })
    },
    revalidateConnection: async () => ({ ok: true, rebuilt: false }),
    touchBackend: async () => ({ ok: true }),
    getPoolLimits: async () => ({ maxBackends: 4, idleMs: 300000 }),
    setPoolLimits: () => {},
    getGatewayWsUrl: async () => ({ ok: true, wsUrl: 'ws://127.0.0.1:5174/mock-gateway' }),
    getGatewayWsUrlFor: async () => ({ ok: true, wsUrl: 'ws://127.0.0.1:5174/mock-gateway' }),
    getAgentRoster: async () => ({ agents: [] }),
    openSessionWindow: async () => ({ ok: true }),
    openSessionInTerminal: async () => ({ ok: true }),
    openWindow: async () => ({ ok: true }),
    openBrowserWindow: async () => ({ ok: true }),
    onBrowserPopoutClosed: dummyUnsubscribe,
    claimAmbientCue: async () => true,

    onPreviewFileChanged: dummyUnsubscribe,
    onWindowStateChanged: dummyUnsubscribe,
    onFocusSession: dummyUnsubscribe,
    onNotificationAction: dummyUnsubscribe,
    onNotificationActivate: dummyUnsubscribe,
    onBackendExit: dummyUnsubscribe,
    onConnectionApplied: dummyUnsubscribe,
    onPowerResume: dummyUnsubscribe,
    onBatteryChanged: dummyUnsubscribe,
    onBootProgress: dummyUnsubscribe,
    onBootstrapEvent: dummyUnsubscribe,

    getBootstrapState: async () => ({
      active: false,
      manifest: null,
      stages: {},
      error: null,
      log: [],
      startedAt: null,
      completedAt: null,
      setupChoice: null,
      unsupportedPlatform: null
    }),
    getVersion: async () => '2.0.0-preview',
    getMachineProfile: async () => ({
      platform: 'windows',
      arch: 'x64',
      cpus: 8,
      locale: typeof navigator !== 'undefined' ? navigator.language : undefined
    }),
    getRemoteDisplayReason: async () => null,
    getOnBattery: async () => false,

    wakeIndicator: {
      getState: async () => ({ active: false, status: 'idle' }),
      setState: () => {},
      onState: dummyUnsubscribe
    },

    introReveal: {
      open: async () => ({ ok: true }),
      close: async () => ({ ok: true }),
      skip: () => {},
      ready: () => {},
      onSkip: dummyUnsubscribe,
      onClosed: dummyUnsubscribe
    },

    petOverlay: {
      open: async () => ({ ok: true }),
      close: async () => ({ ok: true }),
      setBounds: () => {},
      setIgnoreMouse: () => {},
      setFocusable: () => {},
      pushState: () => {},
      control: () => {},
      onState: dummyUnsubscribe,
      onControl: dummyUnsubscribe
    },

    island: {
      getMode: async () => 'docked',
      setMode: () => {},
      toggle: () => {},
      updateRect: () => {},
      pushState: () => {},
      sendControl: () => {},
      getHotkeys: async () => [],
      setHotkey: () => {},
      onMode: dummyUnsubscribe,
      onHover: dummyUnsubscribe,
      onState: dummyUnsubscribe,
      onControl: dummyUnsubscribe
    },

    hud: {
      nativeDrag: false,
      windowing: {
        clientPlacement: true,
        controlDrag: false,
        nativeDrag: false,
        solid: true,
        workspaceTransfer: false
      },
      open: async () => ({ ok: true }),
      close: () => {},
      setIgnoreMouse: () => {},
      beginMove: () => {},
      endMove: () => {},
      moveBy: () => {},
      setWorkspaceTransfer: () => {},
      setBounds: () => {},
      resetLayout: async () => ({ ok: true }),
      getAlwaysOnTop: async () => false,
      setAlwaysOnTop: () => {},
      setFrost: () => {},
      setSession: () => {},
      onGoto: dummyUnsubscribe,
      onChanged: dummyUnsubscribe
    },

    getBootProgress: async () => ({
      progress: 100,
      phase: 'ready',
      message: 'Ready',
      running: false,
      error: null,
      visible: false,
      retryable: false
    }),

    getConnectionConfig: async () => null,
    saveConnectionConfig: async () => ({ ok: true }),

    api: async (request: any) => {
      const url = String(request?.url || request?.path || '')
      console.log('[SHIM API CALL]', url)
      if (url.includes('/terminal')) {
        return { backends: [{ name: 'local', active: true, status: 'ready' }] }
      }
      if (url.includes('/model/info')) {
        return { model: 'meta/llama-3.2-11b-vision-instruct', provider: 'nvidia2' }
      }
      if (url.includes('/model/options')) {
        return {
          providers: [
            { name: 'Nvidia NIM', slug: 'nvidia2', authenticated: true, models: ['meta/llama-3.2-11b-vision-instruct', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'] },
            { name: 'Google Gemini (TokenRouter)', slug: 'tokenrouter', authenticated: true, models: ['google/gemini-3.5-flash-lite', 'google/gemini-2.5-flash'] },
            { name: 'Ollama (Local)', slug: 'ollama', authenticated: true, models: ['llama3.2', 'qwen2.5-coder'] }
          ]
        }
      }
      if (url.includes('/model/auxiliary')) {
        return {
          main: { model: 'meta/llama-3.2-11b-vision-instruct', provider: 'nvidia2' },
          tasks: []
        }
      }
      if (url.includes('/model/moa')) {
        return {
          default_preset: 'default',
          active_preset: 'default',
          presets: {}
        }
      }
      if (url.includes('/sessions/sidebar')) {
        return {
          recents: { sessions: [] },
          cron: { sessions: [] },
          messaging: { sessions: [] }
        }
      }
      if (url.includes('/sessions')) {
        return { sessions: [], items: [] }
      }
      if (url.includes('/profiles')) {
        return { profiles: defaultProfiles }
      }
      if (url.includes('/config/schema')) {
        return { fields: {}, category_order: [] }
      }
      if (url.includes('/config/defaults')) {
        return {
          agent: {
            model: 'meta/llama-3.2-11b-vision-instruct',
            provider: 'nvidia2'
          }
        }
      }
      if (url.includes('/config')) {
        return {
          agent: {
            model: 'meta/llama-3.2-11b-vision-instruct',
            provider: 'nvidia2'
          }
        }
      }
      if (url.includes('/skills')) {
        return []
      }
      if (url.includes('/learning/graph')) {
        const now = Math.floor(Date.now() / 1000)
        const day = 86400
        return {
          clusters: [
            { category: 'architecture', count: 4 },
            { category: 'runtime', count: 3 },
            { category: 'companion', count: 3 },
            { category: 'security', count: 2 },
            { category: 'memory', count: 3 }
          ],
          edges: [
            { source: 'skill-clean-code', target: 'skill-strict-typing' },
            { source: 'skill-clean-code', target: 'skill-pluggable-adapters' },
            { source: 'skill-pluggable-adapters', target: 'skill-swarm-orchestrator' },
            { source: 'skill-swarm-orchestrator', target: 'skill-process-unstuck' },
            { source: 'skill-companion-hud', target: 'skill-liquid-glass' },
            { source: 'skill-companion-hud', target: 'skill-chat-meta-tools' },
            { source: 'skill-swarm-orchestrator', target: 'skill-companion-hud' },
            { source: 'skill-aegis-firewall', target: 'skill-tool-whitelist' },
            { source: 'skill-aegis-firewall', target: 'skill-clean-code' },
            { source: 'mem-profile-en-first', target: 'skill-clean-code' },
            { source: 'mem-user-persona', target: 'skill-swarm-orchestrator' },
            { source: 'mem-starmap-radial', target: 'skill-liquid-glass' }
          ],
          memory: [
            { body: 'Prefers English-First codebases and strict typing without any dynamic casts.', source: 'profile', timestamp: now - 35 * day, title: 'Code Standards' },
            { body: 'Architectural requirement: Zero vendor lock-in with pluggable provider adapters.', source: 'memory', timestamp: now - 20 * day, title: 'Architecture Rules' },
            { body: 'Desktop companion surface operates globally via Alt+Space shortcut.', source: 'memory', timestamp: now - 5 * day, title: 'Companion Feature' },
            { body: 'Uses Windows host with high-DPI glassmorphism rendering.', source: 'profile', timestamp: now - 60 * day, title: 'Environment Setup' }
          ],
          nodes: [
            { category: 'architecture', createdBy: 'agent', id: 'skill-clean-code', kind: 'skill', label: 'Clean Code & Zero Lock-in', pinned: true, state: 'active', timestamp: now - 90 * day, useCount: 94 },
            { category: 'architecture', createdBy: 'agent', id: 'skill-strict-typing', kind: 'skill', label: 'Strict Typing & Boundary Validation', pinned: true, state: 'active', timestamp: now - 75 * day, useCount: 68 },
            { category: 'architecture', createdBy: 'agent', id: 'skill-pluggable-adapters', kind: 'skill', label: 'Pluggable LLM Adapters', pinned: true, state: 'active', timestamp: now - 65 * day, useCount: 82 },
            { category: 'architecture', createdBy: 'agent', id: 'skill-adr-governance', kind: 'skill', label: 'ADR Architectural Decision Records', pinned: false, state: 'active', timestamp: now - 45 * day, useCount: 45 },
            { category: 'runtime', createdBy: 'agent', id: 'skill-swarm-orchestrator', kind: 'skill', label: 'Swarm Multi-Agent Decomposition', pinned: true, state: 'active', timestamp: now - 50 * day, useCount: 76 },
            { category: 'runtime', createdBy: 'agent', id: 'skill-process-unstuck', kind: 'skill', label: 'Failsafe Queue & Process Unstucker', pinned: false, state: 'active', timestamp: now - 30 * day, useCount: 38 },
            { category: 'runtime', createdBy: 'learn', id: 'skill-local-whisper', kind: 'skill', label: 'Local Audio & Whisper STT', pinned: false, state: 'active', timestamp: now - 15 * day, useCount: 29 },
            { category: 'companion', createdBy: 'agent', id: 'skill-companion-hud', kind: 'skill', label: 'Global Alt+Space Floating Surface', pinned: true, state: 'active', timestamp: now - 3 * day, useCount: 52 },
            { category: 'companion', createdBy: 'agent', id: 'skill-liquid-glass', kind: 'skill', label: 'Apple HIG Liquid Glass & Translucency', pinned: false, state: 'active', timestamp: now - 10 * day, useCount: 41 },
            { category: 'companion', createdBy: 'agent', id: 'skill-chat-meta-tools', kind: 'skill', label: 'Chat-First Meta Tools Bridge', pinned: false, state: 'active', timestamp: now - 7 * day, useCount: 34 },
            { category: 'security', createdBy: 'agent', id: 'skill-aegis-firewall', kind: 'skill', label: 'Aegis Semantic Security Firewall', pinned: true, state: 'active', timestamp: now - 55 * day, useCount: 61 },
            { category: 'security', createdBy: 'agent', id: 'skill-tool-whitelist', kind: 'skill', label: 'Dynamic Whitelist Gatekeeper', pinned: false, state: 'active', timestamp: now - 25 * day, useCount: 48 },
            { category: 'memory', createdBy: null, id: 'mem-profile-en-first', kind: 'memory', label: 'EN-First Codebase Directive', memorySource: 'profile', pinned: true, state: 'active', timestamp: now - 80 * day, useCount: 88 },
            { category: 'memory', createdBy: null, id: 'mem-user-persona', kind: 'memory', label: 'Autonomous Engineering Workflow', memorySource: 'profile', pinned: true, state: 'active', timestamp: now - 40 * day, useCount: 63 },
            { category: 'memory', createdBy: null, id: 'mem-starmap-radial', kind: 'memory', label: 'Radial Time Axis & Knowledge Orbs', memorySource: 'memory', pinned: false, state: 'active', timestamp: now - 12 * day, useCount: 27 }
          ],
          stats: {
            scanDurationMs: 42,
            totalClusters: 5,
            totalEdges: 12,
            totalMemories: 3,
            totalNodes: 15,
            totalSkills: 12
          }
        }
      }
      if (url.includes('/sessions/sidebar')) {
        return {
          recents: { sessions: [] },
          cron: { sessions: [] },
          messaging: { sessions: [] }
        }
      }
      if (url.includes('/sessions')) {
        return { sessions: [] }
      }
      if (url.includes('/agents')) {
        return { agents: [] }
      }
      return { ok: true, profiles: defaultProfiles, sessions: [], agents: [], skills: [] }
    },
    notify: async () => ({ ok: true }),
    requestMicrophoneAccess: async () => true,
    // The dictation is a desktop capability: the browser preview has no
    // main process to decide, so the bridge answers that it cannot.
    voice: {
      start: async () => false,
      stop: async () => true,
      toggle: async () => false,
      pushFrame: () => undefined,
      endCapture: () => undefined,
      onEvent: () => () => undefined,
      onCommand: () => () => undefined,
    },
    fetchLinkTitle: async () => '',
    openExternal: async () => undefined,
    selectPaths: async (options?: any) => {
      if ((window as any).__customSelectPaths) {
        return (window as any).__customSelectPaths(options)
      }
      return ['C:/DEV WORKSPACE/Projetos/Zavorth']
    },
    readDir: async (targetPath: string) => {
      if ((window as any).__nodeReadDir) {
        return (window as any).__nodeReadDir(targetPath)
      }
      const norm = targetPath.replace(/\\/g, '/').toLowerCase()
      if (norm.endsWith('/apps')) {
        return {
          entries: [
            { name: 'zavorth-desktop', path: `${targetPath}/zavorth-desktop`, isDirectory: true },
            { name: 'shared', path: `${targetPath}/shared`, isDirectory: true }
          ]
        }
      }
      if (norm.endsWith('/zavorth-desktop')) {
        return {
          entries: [
            { name: 'src', path: `${targetPath}/src`, isDirectory: true },
            { name: 'package.json', path: `${targetPath}/package.json`, isDirectory: false },
            { name: 'tsconfig.json', path: `${targetPath}/tsconfig.json`, isDirectory: false }
          ]
        }
      }
      if (norm.endsWith('/packages')) {
        return {
          entries: [
            { name: 'mascot-engine', path: `${targetPath}/mascot-engine`, isDirectory: true },
            { name: 'cognitive-core', path: `${targetPath}/cognitive-core`, isDirectory: true }
          ]
        }
      }
      if (norm.endsWith('/src')) {
        return {
          entries: [
            { name: 'app', path: `${targetPath}/app`, isDirectory: true },
            { name: 'components', path: `${targetPath}/components`, isDirectory: true },
            { name: 'store', path: `${targetPath}/store`, isDirectory: true },
            { name: 'workbench', path: `${targetPath}/workbench`, isDirectory: true },
            { name: 'main.tsx', path: `${targetPath}/main.tsx`, isDirectory: false }
          ]
        }
      }
      return {
        entries: [
          { name: 'apps', path: `${targetPath}/apps`, isDirectory: true },
          { name: 'config', path: `${targetPath}/config`, isDirectory: true },
          { name: 'packages', path: `${targetPath}/packages`, isDirectory: true },
          { name: 'scripts', path: `${targetPath}/scripts`, isDirectory: true },
          { name: 'src', path: `${targetPath}/src`, isDirectory: true },
          { name: 'AGENTS.md', path: `${targetPath}/AGENTS.md`, isDirectory: false },
          { name: 'package.json', path: `${targetPath}/package.json`, isDirectory: false },
          { name: 'README.md', path: `${targetPath}/README.md`, isDirectory: false },
          { name: 'tsconfig.json', path: `${targetPath}/tsconfig.json`, isDirectory: false }
        ]
      }
    },
    readFileText: async (filePath: string) => {
      if ((window as any).__nodeReadFile) {
        return (window as any).__nodeReadFile(filePath)
      }
      const norm = filePath.replace(/\\/g, '/').toLowerCase()
      if (norm.endsWith('package.json')) {
        const text = JSON.stringify(
          {
            name: 'zavorth-workspace',
            version: '2.4.0',
            private: true,
            description: 'Sovereign Agentic Operating System & Autonomous Cognitive Engine',
            workspaces: ['apps/*', 'packages/*'],
            scripts: {
              dev: 'turbo run dev',
              build: 'turbo run build',
              test: 'turbo run test',
              typecheck: 'turbo run typecheck',
              lint: 'eslint .'
            },
            dependencies: {
              react: '^19.0.0',
              'react-dom': '^19.0.0',
              'lucide-react': '^0.460.0',
              nanostores: '^0.11.3',
              '@nanostores/react': '^0.8.0',
              tailwindcss: '^4.0.0'
            },
            engines: {
              node: '>=22.0.0'
            }
          },
          null,
          2
        )
        return { path: filePath, text, language: 'json', byteSize: text.length }
      }
      if (norm.endsWith('agents.md')) {
        const text = '# Universal Behavior, Safety, and Engineering Guidelines (AGENTS.md)\n\nStrict feature preservation, clean code, strict typing, and zero dead code.\n'
        return { path: filePath, text, language: 'markdown', byteSize: text.length }
      }
      return { path: filePath, text: '// Zavorth source file\nexport const VERSION = "2.4.0";\n', language: 'typescript', byteSize: 45 }
    },
    readFileDataUrl: async (filePath: string) => {
      if ((window as any).__nodeReadFile) {
        const res = await (window as any).__nodeReadFile(filePath)
        return 'data:text/plain;charset=utf-8,' + encodeURIComponent(res.text || '')
      }
      return ''
    },
    writeTextFile: async () => ({ ok: true }),
    gitRoot: async () => 'C:/DEV WORKSPACE/Projetos/Zavorth'
  }

  const createRecursiveMock = (path = ''): any => {
    const target = () => {}
    return new Proxy(target, {
      get(_t, prop: string | symbol) {
        if (typeof prop !== 'string') return undefined
        if (prop === 'then') return undefined
        if (prop === 'toJSON') return () => ({})
        if (prop === 'valueOf') return () => 0
        if (prop === 'toString') return () => `[ProxyMock ${path}.${prop}]`
        if (prop.startsWith('on')) return dummyUnsubscribe

        return createRecursiveMock(path ? `${path}.${prop}` : prop)
      },
      apply(_t, _thisArg, args) {
        const lastPart = path.split('.').pop() || ''
        if (lastPart.startsWith('on') || lastPart.startsWith('set') || lastPart.startsWith('send') || lastPart.startsWith('push')) {
          return undefined
        }
        if (lastPart === 'api') {
          return rawBridge.api(args[0])
        }
        if (lastPart.startsWith('get') || lastPart.startsWith('open') || lastPart.startsWith('claim')) {
          return Promise.resolve({ ok: true, profiles: defaultProfiles })
        }
        return undefined
      }
    })
  }

  window.zavorthDesktop = new Proxy(rawBridge, {
    get(target, prop: string | symbol) {
      if (prop in target) {
        return (target as any)[prop]
      }
      if (typeof prop === 'string') {
        if (prop.startsWith('on')) return dummyUnsubscribe
        return createRecursiveMock(prop)
      }
      return undefined
    }
  }) as any

  if (typeof window.WebSocket !== 'undefined') {
    const OriginalWebSocket = window.WebSocket
    window.WebSocket = class MockWebSocket extends EventTarget {
      static readonly CONNECTING = 0
      static readonly OPEN = 1
      static readonly CLOSING = 2
      static readonly CLOSED = 3

      readonly CONNECTING = 0
      readonly OPEN = 1
      readonly CLOSING = 2
      readonly CLOSED = 3

      readyState = 0
      url: string
      onopen: ((event: any) => void) | null = null
      onmessage: ((event: any) => void) | null = null
      onerror: ((event: any) => void) | null = null
      onclose: ((event: any) => void) | null = null

      constructor(url: string | URL, protocols?: string | string[]) {
        super()
        this.url = String(url)
        if (this.url.includes('mock-gateway') || this.url.includes('5174') || this.url.includes('4174') || this.url.startsWith('ws:')) {
          this.readyState = 0
          setTimeout(() => {
            this.readyState = 1
            const openEvent = new Event('open')
            this.dispatchEvent(openEvent)
            this.onopen?.(openEvent)
          }, 30)
        } else {
          return new OriginalWebSocket(url, protocols) as any
        }
      }

      send(data: string) {
        try {
          const parsed = JSON.parse(data)
          if (parsed.id !== undefined) {
            setTimeout(() => {
              const resp = {
                jsonrpc: '2.0',
                id: parsed.id,
                result: { ok: true, status: 'ready', agents: [], sessions: [] }
              }
              const msgEvent = new MessageEvent('message', { data: JSON.stringify(resp) })
              this.dispatchEvent(msgEvent)
              this.onmessage?.(msgEvent)
            }, 250)
          }
        } catch {}
      }

      close() {
        this.readyState = 3
        const closeEvent = new CloseEvent('close', { code: 1000, reason: 'Normal Closure' })
        this.dispatchEvent(closeEvent)
        this.onclose?.(closeEvent)
      }
    } as any
  }
}
