/**
 * Browser Preview Shim for Zavorth Desktop.
 *
 * When the desktop renderer is loaded directly in a browser (Playwright, web preview,
 * dev testing outside of the Electron wrapper), this shim safely injects an in-memory
 * mock bridge so the application boots into its real functional UI rather than failing
 * with the "Desktop IPC bridge is unavailable" error overlay.
 */

if (typeof window !== 'undefined' && !window.zavorthDesktop) {
  const dummyUnsubscribe = () => () => {}

  const defaultProfiles = [
    { name: 'default', display_name: 'Default Profile', is_default: true }
  ]

  const rawBridge: Record<string, any> = {
    glassSupported: false,
    translucencySupported: false,
    localModelsEnabled: true,
    guestOnboardingEnabled: false,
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
    getGatewayWsUrl: async () => ({ ok: true, url: 'ws://127.0.0.1:5174/mock-gateway' }),
    getGatewayWsUrlFor: async () => ({ ok: true, url: 'ws://127.0.0.1:5174/mock-gateway' }),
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
    getMachineProfile: async () => ({ platform: 'windows', arch: 'x64', cpus: 8 }),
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
      const url = String(request?.url || '')
      if (url.includes('/profiles')) {
        return { profiles: defaultProfiles }
      }
      if (url.includes('/config')) {
        return {
          models: [
            { id: 'claude-3-5-sonnet', name: 'Claude 3.5 Sonnet', provider: 'anthropic' },
            { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai' },
            { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', provider: 'gemini' }
          ],
          defaultModel: 'claude-3-5-sonnet',
          providers: {
            anthropic: { configured: true, active: true },
            openai: { configured: true, active: true },
            gemini: { configured: true, active: true }
          }
        }
      }
      if (url.includes('/skills')) {
        return []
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
    openExternal: async () => undefined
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
}
