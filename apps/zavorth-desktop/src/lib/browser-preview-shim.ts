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
    window.localStorage.setItem('zavorth.onboarding.completed.v1', '1')
    window.localStorage.setItem('zavorth.onboarding.lifecycle_phase.v1', 'done')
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
        error: null,
        fakeMode: false,
        message: 'Ready',
        phase: 'ready',
        progress: 100,
        running: false,
        retryable: false,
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

  const terminalDataListeners = new Map<string, (payload: string) => void>()
  const terminalExitListeners = new Map<string, (payload: { code: number | null; signal: string | null }) => void>()
  const terminalBuffers = new Map<string, string>()

  const PROMPT_STR = '\x1b[38;2;52;211;153mPS\x1b[0m \x1b[38;2;226;232;240mC:\\DEV WORKSPACE\\Projetos\\Zavorth\x1b[0m\x1b[38;2;148;163;184m>\x1b[0m '
  const SHELL_BANNER =
    '\x1b[38;2;148;163;184mWindows PowerShell\x1b[0m\r\n' +
    '\x1b[38;2;100;116;139mCopyright (C) Microsoft Corporation. All rights reserved.\x1b[0m\r\n' +
    '\x1b[38;2;71;85;105mInstall the latest PowerShell for new features and improvements! https://aka.ms/PSWindows\x1b[0m\r\n\r\n' +
    PROMPT_STR

  const rawBridge: Record<string, any> = {
    glassSupported: false,
    translucencySupported: false,
    getAccentColor: async () => '#0078D4',
    onAccentColorChanged: () => () => {},
    localModelsEnabled: true,
    guestOnboardingEnabled: false,
    skipIntro: true,

    terminal: {
      attach: async (id: string) => {
        setTimeout(() => {
          const cb = terminalDataListeners.get(id)
          if (cb) {
            cb(SHELL_BANNER)
          }
        }, 50)
        return true
      },
      cwd: async () => 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
      dispose: async (id: string) => {
        terminalDataListeners.delete(id)
        terminalExitListeners.delete(id)
        terminalBuffers.delete(id)
        return true
      },
      onData: (id: string, callback: (payload: string) => void) => {
        terminalDataListeners.set(id, callback)
        return () => {
          terminalDataListeners.delete(id)
        }
      },
      onExit: (id: string, callback: (payload: { code: number | null; signal: string | null }) => void) => {
        terminalExitListeners.set(id, callback)
        return () => {
          terminalExitListeners.delete(id)
        }
      },
      resize: async () => true,
      start: async (options?: { cols?: number; cwd?: string; rows?: number }) => {
        const id = 'term-preview-1'
        terminalBuffers.set(id, '')
        return {
          id,
          cwd: options?.cwd || 'C:\\DEV WORKSPACE\\Projetos\\Zavorth',
          shell: 'powershell.exe'
        }
      },
      write: async (id: string, data: string) => {
        const cb = terminalDataListeners.get(id)
        if (!cb) return true

        if (data === '\r') {
          const currentCmd = (terminalBuffers.get(id) || '').trim().toLowerCase()
          terminalBuffers.set(id, '')

          if (currentCmd === 'clear' || currentCmd === 'cls') {
            cb('\x1b[2J\x1b[3J\x1b[H' + PROMPT_STR)
          } else if (currentCmd === 'dir' || currentCmd === 'ls') {
            const listing =
              '\r\n\r\n    Directory: C:\\DEV WORKSPACE\\Projetos\\Zavorth\r\n\r\n' +
              'Mode                 LastWriteTime         Length Name\r\n' +
              '----                 -------------         ------ ----\r\n' +
              'd-----        02/11/2026     20:45                apps\r\n' +
              'd-----        02/11/2026     20:45                config\r\n' +
              'd-----        02/11/2026     20:45                packages\r\n' +
              'd-----        02/11/2026     20:45                scripts\r\n' +
              'd-----        02/11/2026     20:45                src\r\n' +
              '-a----        02/11/2026     20:45           5230 AGENTS.md\r\n' +
              '-a----        02/11/2026     20:45           1420 package.json\r\n' +
              '-a----        02/11/2026     20:45           2100 README.md\r\n' +
              '-a----        02/11/2026     20:45            680 tsconfig.json\r\n\r\n'
            cb(listing + PROMPT_STR)
          } else if (currentCmd === 'git status') {
            const statusOutput =
              '\r\nOn branch codex/studio-phase1-audit-fixes\r\nnothing to commit, working tree clean\r\n\r\n'
            cb(statusOutput + PROMPT_STR)
          } else if (currentCmd.length > 0) {
            cb(`\r\n\x1b[38;2;148;163;184m${currentCmd}: command completed.\x1b[0m\r\n\r\n` + PROMPT_STR)
          } else {
            cb('\r\n' + PROMPT_STR)
          }
        } else if (data === '\u007f' || data === '\b') {
          const curr = terminalBuffers.get(id) || ''
          if (curr.length > 0) {
            terminalBuffers.set(id, curr.slice(0, -1))
            cb('\b \b')
          }
        } else if (data === '\u0003') {
          terminalBuffers.set(id, '')
          cb('^C\r\n' + PROMPT_STR)
        } else {
          const curr = terminalBuffers.get(id) || ''
          terminalBuffers.set(id, curr + data)
          cb(data)
        }
        return true
      }
    },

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
            }, 10)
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
