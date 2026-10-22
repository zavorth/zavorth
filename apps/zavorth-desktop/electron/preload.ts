import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'

import type { DesktopProfileRoute } from './desktop-profile'

// Which translucency the OS can back. Asked synchronously because the renderer
// needs it before its first paint, and answered by main because deciding it
// needs `os.release()` — a sandboxed preload may only require electron, events,
// timers and url, so importing node:os here throws before contextBridge runs
// and takes the ENTIRE bridge down with it (window.zavorthDesktop undefined =>
// "Desktop IPC bridge is unavailable"). No reply means no glass, which degrades
// to an ordinary opaque window rather than a page thinned over nothing.
const translucencySupport = ipcRenderer.sendSync('zavorth:translucency:support')
const hudWindowing = ipcRenderer.sendSync('zavorth:hud:windowing')
const hudNativeDrag = hudWindowing?.nativeDrag === true
const launchFlags = ipcRenderer.sendSync('zavorth:launch-flags')

const desktopBridge = {
  glassSupported: translucencySupport?.glass === true,
  translucencySupported: translucencySupport?.translucency === true,
  // Launch-flag fact: the app was started with --local, so the renderer may
  // show the local-models surfaces. Static for the window's lifetime.
  localModelsEnabled: launchFlags?.localModels === true,
  // Launch-flag fact: guest onboarding is on for this launch
  // (ZAVORTH_GUEST_ONBOARDING=1 or --guest-onboarding). Read-only; the same
  // decision is stamped onto every backend the app spawns.
  guestOnboardingEnabled: launchFlags?.guestOnboarding === true,
  // Launch-flag fact: skip the first-run film (ZAVORTH_SKIP_INTRO=1 or
  // --skip-intro). Rehearsal aid for the guided chat behind it.
  skipIntro: launchFlags?.skipIntro === true,
  getConnection: (profile, opts) => ipcRenderer.invoke('zavorth:connection', profile, opts),
  // Registry-scoped backend resolution: { connectionId, profile } → descriptor.
  getConnectionFor: payload => ipcRenderer.invoke('zavorth:connection:for', payload),
  getProfileRoutes: profiles => ipcRenderer.invoke('zavorth:plugin-profile-routes', profiles),
  revalidateConnection: () => ipcRenderer.invoke('zavorth:connection:revalidate'),
  touchBackend: profile => ipcRenderer.invoke('zavorth:backend:touch', profile),
  getPoolLimits: () => ipcRenderer.invoke('zavorth:pool-limits:get'),
  setPoolLimits: limits => ipcRenderer.invoke('zavorth:pool-limits:set', limits),
  getGatewayWsUrl: profile => ipcRenderer.invoke('zavorth:gateway:ws-url', profile),
  // Registry-scoped fresh WS URL: { connectionId, profile } → result shape of
  // getGatewayWsUrl, minted against that connection's backend.
  getGatewayWsUrlFor: payload => ipcRenderer.invoke('zavorth:gateway:ws-url-for', payload),
  // Union agent roster across every registered connection.
  getAgentRoster: () => ipcRenderer.invoke('zavorth:agents:roster'),
  openSessionWindow: (sessionId, opts) => ipcRenderer.invoke('zavorth:window:openSession', sessionId, opts),
  openSessionInTerminal: (sessionId, opts) => ipcRenderer.invoke('zavorth:window:openInTerminal', sessionId, opts),
  openWindow: (options?: DesktopProfileRoute) => ipcRenderer.invoke('zavorth:window:openInstance', options),
  openBrowserWindow: tabId => ipcRenderer.invoke('zavorth:window:openBrowser', tabId),
  onBrowserPopoutClosed: callback => {
    const listener = (_event, tabId) => callback(tabId)
    ipcRenderer.on('zavorth:browser-popout:closed', listener)

    return () => ipcRenderer.removeListener('zavorth:browser-popout:closed', listener)
  },
  claimAmbientCue: key => ipcRenderer.invoke('zavorth:ambient:claim', key),
  wakeIndicator: {
    getState: () => ipcRenderer.invoke('zavorth:wake-indicator:get'),
    setState: state => ipcRenderer.send('zavorth:wake-indicator:set', state),
    onState: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('zavorth:wake-indicator:state', listener)

      return () => ipcRenderer.removeListener('zavorth:wake-indicator:state', listener)
    }
  },
  chatOnboarding: {
    grow: request => ipcRenderer.send('zavorth:chat-onboarding:grow', request),
    soloBoot: () => ipcRenderer.send('zavorth:chat-onboarding:solo-boot')
  },
  introReveal: {
    open: (payload?: { hideMain?: boolean }) => ipcRenderer.invoke('zavorth:intro-reveal:open', payload),
    close: (payload?: { showMain?: boolean }) => ipcRenderer.invoke('zavorth:intro-reveal:close', payload),
    skip: () => ipcRenderer.send('zavorth:intro-reveal:skip'),
    ready: () => ipcRenderer.send('zavorth:intro-reveal:ready'),
    onSkip: callback => {
      const listener = () => callback()

      ipcRenderer.on('zavorth:intro-reveal:skip', listener)

      return () => ipcRenderer.removeListener('zavorth:intro-reveal:skip', listener)
    },
    onClosed: callback => {
      const listener = () => callback()

      ipcRenderer.on('zavorth:intro-reveal:closed', listener)

      return () => ipcRenderer.removeListener('zavorth:intro-reveal:closed', listener)
    }
  },
  petOverlay: {
    // Main renderer → main process: window lifecycle + drag. `request` is
    // `{ bounds, screen }`; resolves with the screen bounds it actually used.
    open: request => ipcRenderer.invoke('zavorth:pet-overlay:open', request),
    close: () => ipcRenderer.invoke('zavorth:pet-overlay:close'),
    setBounds: bounds => ipcRenderer.send('zavorth:pet-overlay:set-bounds', bounds),
    setIgnoreMouse: ignore => ipcRenderer.send('zavorth:pet-overlay:ignore-mouse', ignore),
    // Flip the overlay focusable (and focus it) while the composer needs keys.
    setFocusable: focusable => ipcRenderer.send('zavorth:pet-overlay:set-focusable', focusable),
    // Main renderer → overlay (forwarded by main): push the latest pet state.
    pushState: payload => ipcRenderer.send('zavorth:pet-overlay:state', payload),
    // Overlay → main renderer (forwarded by main): pop back in / composer submit.
    control: payload => ipcRenderer.send('zavorth:pet-overlay:control', payload),
    // Overlay subscribes to state pushes.
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:pet-overlay:state', listener)

      return () => ipcRenderer.removeListener('zavorth:pet-overlay:state', listener)
    },
    // Main renderer subscribes to overlay control messages.
    onControl: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:pet-overlay:control', listener)

      return () => ipcRenderer.removeListener('zavorth:pet-overlay:control', listener)
    }
  },
  island: {
    getMode: () => ipcRenderer.invoke('zavorth:island:get-mode'),
    setMode: mode => ipcRenderer.send('zavorth:island:set-mode', mode),
    toggle: () => ipcRenderer.send('zavorth:island:toggle'),
    updateRect: rect => ipcRenderer.send('zavorth:island:update-rect', rect),
    pushState: payload => ipcRenderer.send('zavorth:island:state', payload),
    sendControl: payload => ipcRenderer.send('zavorth:island:control', payload),
    // Hotkey registry truth: every named island shortcut with defaults,
    // persisted override, exclusive effective combos and live registration
    // state. Main is the authority; the island settings UI renders from this.
    getHotkeys: () => ipcRenderer.invoke('zavorth:island:hotkeys:get'),
    // Rebind one action (null = reset to defaults). Replies with the
    // authoritative result — including taken combos when another app owns
    // the chord — so the UI can surface failures instead of guessing.
    setHotkey: (action, accelerator) =>
      ipcRenderer.invoke('zavorth:island:hotkeys:set', { action, accelerator }),
    onMode: callback => {
      const listener = (_event, mode) => callback(mode)
      ipcRenderer.on('zavorth:island:mode', listener)

      return () => ipcRenderer.removeListener('zavorth:island:mode', listener)
    },
    onHover: callback => {
      const listener = (_event, hovered) => callback(hovered)
      ipcRenderer.on('zavorth:island:hover', listener)

      return () => ipcRenderer.removeListener('zavorth:island:hover', listener)
    },
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:island:state', listener)

      return () => ipcRenderer.removeListener('zavorth:island:state', listener)
    },
    onControl: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:island:control', listener)

      return () => ipcRenderer.removeListener('zavorth:island:control', listener)
    }
  },
  // HUD mode: the chrome-free floating chat. A full app renderer (own gateway)
  // sized as a floating bar, so it mounts the real composer. Main owns the
  // window; `onChanged` keeps every window's toggle truthful.
  hud: {
    nativeDrag: hudNativeDrag,
    windowing: {
      clientPlacement: hudWindowing?.clientPlacement !== false,
      controlDrag: hudWindowing?.controlDrag === true,
      nativeDrag: hudNativeDrag,
      solid: hudWindowing?.solid === true,
      workspaceTransfer: hudWindowing?.workspaceTransfer === true
    },
    open: request => ipcRenderer.invoke('zavorth:hud:open', request),
    close: () => ipcRenderer.invoke('zavorth:hud:close'),
    setIgnoreMouse: ignore => ipcRenderer.send('zavorth:hud:ignore-mouse', ignore),
    beginMove: () => ipcRenderer.send('zavorth:hud:begin-move'),
    endMove: () => ipcRenderer.send('zavorth:hud:end-move'),
    moveBy: delta => ipcRenderer.send('zavorth:hud:move-by', delta),
    setWorkspaceTransfer: transferring => ipcRenderer.send('zavorth:hud:workspace-transfer', transferring),
    setBounds: bounds => ipcRenderer.send('zavorth:hud:set-bounds', bounds),
    resetLayout: () => ipcRenderer.invoke('zavorth:hud:reset-layout'),
    // Opt-in overlay z-order (default OFF). Main persists it so a fresh spawn
    // honours the choice without the renderer's help; the replies are
    // authoritative so the HUD's toggle adopts main's answer.
    getAlwaysOnTop: () => ipcRenderer.invoke('zavorth:hud:always-on-top:get'),
    setAlwaysOnTop: (on: boolean) => ipcRenderer.invoke('zavorth:hud:set-always-on-top', on),
    // Whether the band covers the window below the bar. Main pairs it with the
    // user's translucency setting to decide the native frost (macOS vibrancy /
    // Windows 11 DWM backdrop) — see hudFrostFor.
    setFrost: showing => ipcRenderer.invoke('zavorth:hud:frost', showing),
    // The HUD tells main which session it is on; main hands that back to the
    // app window when the HUD closes, so the app can re-home onto it.
    setSession: sessionId => ipcRenderer.send('zavorth:hud:session', sessionId),
    onGoto: callback => {
      const listener = (_event, sessionId) => callback(sessionId)
      ipcRenderer.on('zavorth:hud:goto', listener)

      return () => ipcRenderer.removeListener('zavorth:hud:goto', listener)
    },
    onChanged: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('zavorth:hud:changed', listener)

      return () => ipcRenderer.removeListener('zavorth:hud:changed', listener)
    },
    // Linux only, and silent elsewhere: where the cursor is, in page
    // coordinates, or null when it has left the window. Stands in for the
    // mousemove that `setIgnoreMouseEvents(true, { forward: true })` delivers on
    // macOS and Windows but not here.
    onCursor: callback => {
      const listener = (_event, point) => callback(point)
      ipcRenderer.on('zavorth:hud:cursor', listener)

      return () => ipcRenderer.removeListener('zavorth:hud:cursor', listener)
    },
    // Main's game-overlay watch: whether a fullscreen app (a game) is under
    // the HUD, so the renderer can step back to the low-opacity overlay
    // treatment while one owns the screen.
    onGameOverlay: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('zavorth:hud:game-overlay', listener)

      return () => ipcRenderer.removeListener('zavorth:hud:game-overlay', listener)
    }
  },
  // Quick Entry: the global-hotkey mini composer window. Main owns the OS
  // shortcut + the persisted preference; the quick window only captures text
  // and hands it back, and the primary renderer submits it through the normal
  // prompt path.
  quickEntry: {
    getSettings: () => ipcRenderer.invoke('zavorth:quick-entry:settings:get'),
    setSettings: patch => ipcRenderer.invoke('zavorth:quick-entry:settings:set', patch),
    submit: payload => ipcRenderer.send('zavorth:quick-entry:submit', payload),
    dismiss: () => ipcRenderer.send('zavorth:quick-entry:dismiss'),
    // Primary renderer → main → quick window: gateway connection state + the
    // recent-session options the target picker offers. Main caches the latest
    // payload so a freshly spawned quick window starts from truth.
    pushState: payload => ipcRenderer.send('zavorth:quick-entry:state', payload),
    // Quick window subscribes to those pushes.
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:quick-entry:state', listener)

      return () => ipcRenderer.removeListener('zavorth:quick-entry:state', listener)
    },
    // Main → primary renderer: a submit captured by the quick window.
    onSubmit: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:quick-entry:submit', listener)

      return () => ipcRenderer.removeListener('zavorth:quick-entry:submit', listener)
    },
    // Main → quick window: you were just summoned (reset draft + refocus).
    onShown: callback => {
      const listener = () => callback()
      ipcRenderer.on('zavorth:quick-entry:shown', listener)

      return () => ipcRenderer.removeListener('zavorth:quick-entry:shown', listener)
    }
  },
  getBootProgress: () => ipcRenderer.invoke('zavorth:boot-progress:get'),
  getConnectionConfig: profile => ipcRenderer.invoke('zavorth:connection-config:get', profile),
  saveConnectionConfig: payload => ipcRenderer.invoke('zavorth:connection-config:save', payload),
  applyConnectionConfig: payload => ipcRenderer.invoke('zavorth:connection-config:apply', payload),
  testConnectionConfig: payload => ipcRenderer.invoke('zavorth:connection-config:test', payload),
  // Opt-in OS-keychain encryption for stored gateway secrets (default off —
  // see secret-storage-policy.ts). get never touches the OS keychain.
  getSecretStorageEncryption: () => ipcRenderer.invoke('zavorth:secret-storage:get'),
  setSecretStorageEncryption: (on: boolean) => ipcRenderer.invoke('zavorth:secret-storage:set', on),
  // v2 multi-connection registry: named agent sources (local / remote / cloud / ssh).
  connections: {
    list: () => ipcRenderer.invoke('zavorth:connections:list'),
    save: payload => ipcRenderer.invoke('zavorth:connections:save', payload),
    remove: id => ipcRenderer.invoke('zavorth:connections:remove', id),
    setPrimary: id => ipcRenderer.invoke('zavorth:connections:set-primary', id),
    setLaunchMode: mode => ipcRenderer.invoke('zavorth:connections:set-launch-mode', mode),
    setLastUsed: id => ipcRenderer.invoke('zavorth:connections:set-last-used', id),
    test: id => ipcRenderer.invoke('zavorth:connections:test', id),
    updateManaged: id => ipcRenderer.invoke('zavorth:connections:update-managed', id),
    // Fan out `zavorth update` to every eligible registered connection.
    // Optional excludeIds skips rows the caller updates through another path.
    updateAll: options => ipcRenderer.invoke('zavorth:connections:update-all', options),
    // Registry lifecycle push (main → renderer): a connection was removed or
    // materially edited, so secondaries scoped to it must be disposed (and,
    // for edits, re-dialed at the new target).
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:connections:changed', listener)

      return () => ipcRenderer.removeListener('zavorth:connections:changed', listener)
    }
  },
  sshConfigHosts: () => ipcRenderer.invoke('zavorth:ssh-config:hosts'),
  sshResolveHost: host => ipcRenderer.invoke('zavorth:ssh-config:resolve', host),
  probeConnectionConfig: remoteUrl => ipcRenderer.invoke('zavorth:connection-config:probe', remoteUrl),
  oauthLoginConnectionConfig: remoteUrl => ipcRenderer.invoke('zavorth:connection-config:oauth-login', remoteUrl),
  oauthLogoutConnectionConfig: remoteUrl => ipcRenderer.invoke('zavorth:connection-config:oauth-logout', remoteUrl),
  // Zavorth Cloud: one portal login powers discovery + silent per-agent sign-in
  // (cloud-auto-discovery Phase 3).
  cloud: {
    status: () => ipcRenderer.invoke('zavorth:cloud:status'),
    login: () => ipcRenderer.invoke('zavorth:cloud:login'),
    logout: () => ipcRenderer.invoke('zavorth:cloud:logout'),
    discover: org => ipcRenderer.invoke('zavorth:cloud:discover', org),
    agentSignIn: dashboardUrl => ipcRenderer.invoke('zavorth:cloud:agent-sign-in', dashboardUrl)
  },
  profile: {
    getDefault: () => ipcRenderer.invoke('zavorth:profile:default:get'),
    setDefault: (route: DesktopProfileRoute) => ipcRenderer.invoke('zavorth:profile:default:set', route),
    onDefaultChanged: (callback: (route: DesktopProfileRoute | null) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, route: DesktopProfileRoute | null) => callback(route)
      ipcRenderer.on('zavorth:profile:default:changed', listener)

      return () => ipcRenderer.removeListener('zavorth:profile:default:changed', listener)
    },
    get: () => ipcRenderer.invoke('zavorth:profile:get'),
    remember: name => ipcRenderer.invoke('zavorth:profile:remember', name),
    set: name => ipcRenderer.invoke('zavorth:profile:set', name)
  },
  api: request => ipcRenderer.invoke('zavorth:api', request),
  notify: payload => ipcRenderer.invoke('zavorth:notify', payload),
  requestMicrophoneAccess: () => ipcRenderer.invoke('zavorth:requestMicrophoneAccess'),
  readWindowBelow: () => ipcRenderer.invoke('zavorth:window:readBelow'),
  readFileDataUrl: filePath => ipcRenderer.invoke('zavorth:readFileDataUrl', filePath),
  readFileDataUrlForAttach: filePath => ipcRenderer.invoke('zavorth:readFileDataUrlForAttach', filePath),
  dataUrlReadMax: {
    get: () => ipcRenderer.invoke('zavorth:data-url-read-max:get'),
    set: maxMb => ipcRenderer.invoke('zavorth:data-url-read-max:set', maxMb)
  },
  readFileText: filePath => ipcRenderer.invoke('zavorth:readFileText', filePath),
  readPluginSource: (filePath: string) => ipcRenderer.invoke('zavorth:readPluginSource', filePath),
  writeFileText: (payload: { path: string; text: string }) => ipcRenderer.invoke('zavorth:writeFileText', payload),
  selectPaths: options => ipcRenderer.invoke('zavorth:selectPaths', options),
  selectSavePath: options => ipcRenderer.invoke('zavorth:selectSavePath', options),
  writeClipboard: text => ipcRenderer.invoke('zavorth:writeClipboard', text),
  readClipboard: () => ipcRenderer.invoke('zavorth:readClipboard'),
  saveGatewayFile: payload => ipcRenderer.invoke('zavorth:saveGatewayFile', payload),
  saveImageFromUrl: url => ipcRenderer.invoke('zavorth:saveImageFromUrl', url),
  contextMenuEdit: command => ipcRenderer.invoke('zavorth:context-menu:edit', command),
  contextMenuCopyImage: () => ipcRenderer.invoke('zavorth:context-menu:copy-image'),
  contextMenuSpellcheck: action => ipcRenderer.invoke('zavorth:context-menu:spellcheck', action),
  contextMenuGuestAddWord: payload => ipcRenderer.invoke('zavorth:context-menu:guest-add-word', payload),
  onContextMenuSpellcheck: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:context-menu-spellcheck', listener)

    return () => ipcRenderer.removeListener('zavorth:context-menu-spellcheck', listener)
  },
  saveImageBuffer: (data, ext, name) => ipcRenderer.invoke('zavorth:saveImageBuffer', { data, ext, name }),
  capturePreview: payload => ipcRenderer.invoke('zavorth:capturePreview', payload),
  savePastedText: text => ipcRenderer.invoke('zavorth:savePastedText', { text }),
  saveClipboardImage: () => ipcRenderer.invoke('zavorth:saveClipboardImage'),
  getPathForFile: file => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },
  normalizePreviewTarget: (target, baseDir) => ipcRenderer.invoke('zavorth:normalizePreviewTarget', target, baseDir),
  watchPreviewFile: url => ipcRenderer.invoke('zavorth:watchPreviewFile', url),
  watchDirectory: dir => ipcRenderer.invoke('zavorth:watchDirectory', dir),
  stopPreviewFileWatch: id => ipcRenderer.invoke('zavorth:stopPreviewFileWatch', id),
  setActiveWork: payload => ipcRenderer.send('zavorth:active-work', payload),
  setTitleBarTheme: payload => ipcRenderer.send('zavorth:titlebar-theme', payload),
  setNativeTheme: mode => ipcRenderer.send('zavorth:native-theme', mode),
  setTranslucency: payload => ipcRenderer.send('zavorth:translucency', payload),
  setKeepAwake: on => ipcRenderer.send('zavorth:keep-awake', on),
  setDisableF12: blocked => ipcRenderer.send('zavorth:devtools:disable-f12', blocked),
  setPreviewShortcutActive: active => ipcRenderer.send('zavorth:previewShortcutActive', Boolean(active)),
  openExternal: url => ipcRenderer.invoke('zavorth:openExternal', url),
  mcpOauth: {
    // One-shot loopback listener for MCP OAuth against remote backends: bind
    // on this machine, hand redirectUri to mcp.servers.oauth.start, then wait
    // for the provider redirect and relay code/state via oauth.callback.
    listen: () => ipcRenderer.invoke('zavorth:mcp-oauth:listen'),
    wait: (id, timeoutMs) => ipcRenderer.invoke('zavorth:mcp-oauth:wait', id, timeoutMs),
    cancel: id => ipcRenderer.invoke('zavorth:mcp-oauth:cancel', id)
  },
  openPreviewInBrowser: url => ipcRenderer.invoke('zavorth:openPreviewInBrowser', url),
  reachPreviewUrl: url => ipcRenderer.invoke('zavorth:preview:reach', url),
  setActiveConnectionRoute: route => ipcRenderer.send('zavorth:connection:active-route', route),
  fetchLinkTitle: url => ipcRenderer.invoke('zavorth:fetchLinkTitle', url),
  resolveFavicon: url => ipcRenderer.invoke('zavorth:resolveFavicon', url),
  sanitizeWorkspaceCwd: cwd => ipcRenderer.invoke('zavorth:workspace:sanitize', cwd),
  settings: {
    getDefaultProjectDir: () => ipcRenderer.invoke('zavorth:setting:defaultProjectDir:get'),
    setDefaultProjectDir: dir => ipcRenderer.invoke('zavorth:setting:defaultProjectDir:set', dir),
    pickDefaultProjectDir: () => ipcRenderer.invoke('zavorth:setting:defaultProjectDir:pick')
  },
  zoom: {
    // Current zoom of this window, as { level, percent }.
    get: () => ipcRenderer.invoke('zavorth:zoom:get'),
    // Synchronous zoom factor (1 = 100%). Coordinate math needs it in the
    // same tick as the event it converts, so no IPC round-trip here.
    factor: () => webFrame.getZoomFactor(),
    setPercent: percent => ipcRenderer.send('zavorth:zoom:set-percent', percent),
    // Fires on every zoom change, including the Ctrl/Cmd +/-/0 shortcuts,
    // so the settings UI can stay in sync with the keyboard.
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:zoom:changed', listener)

      return () => ipcRenderer.removeListener('zavorth:zoom:changed', listener)
    }
  },
  revealLogs: () => ipcRenderer.invoke('zavorth:logs:reveal'),
  getRecentLogs: () => ipcRenderer.invoke('zavorth:logs:recent'),
  // Fire-and-forget: persists a renderer error-boundary catch (with component
  // stack) to desktop.log so crashes survive the window.
  reportRendererError: report => ipcRenderer.send('zavorth:logs:renderer-error', report),
  send: (channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args),
  readDir: dirPath => ipcRenderer.invoke('zavorth:fs:readDir', dirPath),
  gitRoot: startPath => ipcRenderer.invoke('zavorth:fs:gitRoot', startPath),
  revealPath: targetPath => ipcRenderer.invoke('zavorth:fs:reveal', targetPath),
  openDir: dirPath => ipcRenderer.invoke('zavorth:fs:openDir', dirPath),
  desktopPluginsRoot: () => ipcRenderer.invoke('zavorth:fs:desktopPluginsRoot'),
  reconcileDesktopPlugins: () => ipcRenderer.invoke('zavorth:fs:reconcileDesktopPlugins'),
  logsRoot: () => ipcRenderer.invoke('zavorth:fs:logsRoot'),
  renamePath: (targetPath, newName) => ipcRenderer.invoke('zavorth:fs:rename', targetPath, newName),
  writeTextFile: (filePath, content) => ipcRenderer.invoke('zavorth:fs:writeText', filePath, content),
  trashPath: targetPath => ipcRenderer.invoke('zavorth:fs:trash', targetPath),
  git: {
    worktreeList: repoPath => ipcRenderer.invoke('zavorth:git:worktreeList', repoPath),
    worktreeAdd: (repoPath, options) => ipcRenderer.invoke('zavorth:git:worktreeAdd', repoPath, options),
    worktreeRemove: (repoPath, worktreePath, options) =>
      ipcRenderer.invoke('zavorth:git:worktreeRemove', repoPath, worktreePath, options),
    branchSwitch: (repoPath, branch) => ipcRenderer.invoke('zavorth:git:branchSwitch', repoPath, branch),
    branchList: repoPath => ipcRenderer.invoke('zavorth:git:branchList', repoPath),
    baseBranchList: repoPath => ipcRenderer.invoke('zavorth:git:baseBranchList', repoPath),
    repoStatus: repoPath => ipcRenderer.invoke('zavorth:git:repoStatus', repoPath),
    fileDiff: (repoPath, filePath) => ipcRenderer.invoke('zavorth:git:fileDiff', repoPath, filePath),
    scanRepos: (roots, options) => ipcRenderer.invoke('zavorth:git:scanRepos', roots, options),
    review: {
      list: (repoPath, scope, baseRef) => ipcRenderer.invoke('zavorth:git:review:list', repoPath, scope, baseRef),
      diff: (repoPath, filePath, scope, baseRef, staged) =>
        ipcRenderer.invoke('zavorth:git:review:diff', repoPath, filePath, scope, baseRef, staged),
      stage: (repoPath, filePath) => ipcRenderer.invoke('zavorth:git:review:stage', repoPath, filePath),
      unstage: (repoPath, filePath) => ipcRenderer.invoke('zavorth:git:review:unstage', repoPath, filePath),
      revert: (repoPath, filePath) => ipcRenderer.invoke('zavorth:git:review:revert', repoPath, filePath),
      revParse: (repoPath, ref) => ipcRenderer.invoke('zavorth:git:review:revParse', repoPath, ref),
      commit: (repoPath, message, push) => ipcRenderer.invoke('zavorth:git:review:commit', repoPath, message, push),
      commitContext: repoPath => ipcRenderer.invoke('zavorth:git:review:commitContext', repoPath),
      push: repoPath => ipcRenderer.invoke('zavorth:git:review:push', repoPath),
      shipInfo: repoPath => ipcRenderer.invoke('zavorth:git:review:shipInfo', repoPath),
      prList: (repoPath, branches, numbers) =>
        ipcRenderer.invoke('zavorth:git:review:prList', repoPath, branches, numbers),
      fetchPrComment: (repoPath, url) => ipcRenderer.invoke('zavorth:git:review:fetchPrComment', repoPath, url),
      createPr: repoPath => ipcRenderer.invoke('zavorth:git:review:createPr', repoPath)
    }
  },
  terminal: {
    attach: id => ipcRenderer.invoke('zavorth:terminal:attach', id),
    cwd: id => ipcRenderer.invoke('zavorth:terminal:cwd', id),
    dispose: id => ipcRenderer.invoke('zavorth:terminal:dispose', id),
    resize: (id, size) => ipcRenderer.invoke('zavorth:terminal:resize', id, size),
    start: options => ipcRenderer.invoke('zavorth:terminal:start', options),
    write: (id, data) => ipcRenderer.invoke('zavorth:terminal:write', id, data),
    onData: (id, callback) => {
      const channel = `zavorth:terminal:${id}:data`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    },
    onExit: (id, callback) => {
      const channel = `zavorth:terminal:${id}:exit`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    }
  },
  onClosePreviewRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:close-preview-requested', listener)

    return () => ipcRenderer.removeListener('zavorth:close-preview-requested', listener)
  },
  onPreviewNav: callback => {
    const listener = (_event, command) => callback(command)
    ipcRenderer.on('zavorth:preview-nav', listener)

    return () => ipcRenderer.removeListener('zavorth:preview-nav', listener)
  },
  onOpenFolderRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:open-folder-requested', listener)

    return () => ipcRenderer.removeListener('zavorth:open-folder-requested', listener)
  },
  onOpenUpdatesRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:open-updates', listener)

    return () => ipcRenderer.removeListener('zavorth:open-updates', listener)
  },
  onDeepLink: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:deep-link', listener)

    return () => ipcRenderer.removeListener('zavorth:deep-link', listener)
  },
  signalDeepLinkReady: () => ipcRenderer.invoke('zavorth:deep-link-ready'),
  probePluginRepo: payload => ipcRenderer.invoke('zavorth:plugin:probe', payload),
  installDesktopPlugin: payload => ipcRenderer.invoke('zavorth:plugin:installDesktop', payload),
  onWindowStateChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:window-state-changed', listener)

    return () => ipcRenderer.removeListener('zavorth:window-state-changed', listener)
  },
  onFocusSession: callback => {
    const listener = (_event, sessionId) => callback(sessionId)
    ipcRenderer.on('zavorth:focus-session', listener)

    return () => ipcRenderer.removeListener('zavorth:focus-session', listener)
  },
  onNotificationAction: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:notification-action', listener)

    return () => ipcRenderer.removeListener('zavorth:notification-action', listener)
  },
  onNotificationActivate: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:notification-activate', listener)

    return () => ipcRenderer.removeListener('zavorth:notification-activate', listener)
  },
  onPreviewFileChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:preview-file-changed', listener)

    return () => ipcRenderer.removeListener('zavorth:preview-file-changed', listener)
  },
  onBackendExit: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:backend-exit', listener)

    return () => ipcRenderer.removeListener('zavorth:backend-exit', listener)
  },
  // Soft gateway-mode apply finished tearing down the primary backend. Renderer
  // should wipe session lists + re-dial without a window reload.
  onConnectionApplied: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:connection:applied', listener)

    return () => ipcRenderer.removeListener('zavorth:connection:applied', listener)
  },
  onPowerResume: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:power-resume', listener)

    return () => ipcRenderer.removeListener('zavorth:power-resume', listener)
  },
  // AC ↔ battery transitions; renderers slow their backstop polls on battery.
  getOnBattery: () => ipcRenderer.invoke('zavorth:power-battery:get'),
  onBatteryChanged: callback => {
    const listener = (_event, onBattery) => callback(Boolean(onBattery))
    ipcRenderer.on('zavorth:power-battery', listener)

    return () => ipcRenderer.removeListener('zavorth:power-battery', listener)
  },
  onBootProgress: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:boot-progress', listener)

    return () => ipcRenderer.removeListener('zavorth:boot-progress', listener)
  },
  // First-launch bootstrap progress -- emitted by the install.ps1 stage
  // runner in main.ts (apps/desktop/electron/bootstrap-runner.ts).
  // Renderer's install overlay subscribes to live events and queries the
  // current snapshot via getBootstrapState() to recover after a devtools
  // reload mid-bootstrap.
  getBootstrapState: () => ipcRenderer.invoke('zavorth:bootstrap:get'),
  selectWorkspaceFolder: () => ipcRenderer.invoke('zavorth:workspace:select-folder'),
  continueBootstrapLocal: (workspacePath?: string) =>
    ipcRenderer.invoke('zavorth:bootstrap:continue-local', workspacePath),
  recycleBackend: profile => ipcRenderer.invoke('zavorth:backend:recycle', profile),
  resetBootstrap: () => ipcRenderer.invoke('zavorth:bootstrap:reset'),
  repairBootstrap: () => ipcRenderer.invoke('zavorth:bootstrap:repair'),
  cancelBootstrap: () => ipcRenderer.invoke('zavorth:bootstrap:cancel'),
  onBootstrapEvent: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('zavorth:bootstrap:event', listener)

    return () => ipcRenderer.removeListener('zavorth:bootstrap:event', listener)
  },
  getVersion: () => ipcRenderer.invoke('zavorth:version'),
  relaunchApp: () => ipcRenderer.invoke('zavorth:app:relaunch'),
  getMachineProfile: () => ipcRenderer.invoke('zavorth:machine:profile'),
  getRemoteDisplayReason: () => ipcRenderer.invoke('zavorth:get-remote-display-reason'),
  uninstall: {
    summary: () => ipcRenderer.invoke('zavorth:uninstall:summary'),
    run: mode => ipcRenderer.invoke('zavorth:uninstall:run', { mode })
  },
  updates: {
    check: opts => ipcRenderer.invoke('zavorth:updates:check', opts),
    apply: opts => ipcRenderer.invoke('zavorth:updates:apply', opts),
    getBranch: () => ipcRenderer.invoke('zavorth:updates:branch:get'),
    setBranch: name => ipcRenderer.invoke('zavorth:updates:branch:set', name),
    onProgress: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('zavorth:updates:progress', listener)

      return () => ipcRenderer.removeListener('zavorth:updates:progress', listener)
    }
  },
  capabilities: {
    list: () => ipcRenderer.invoke('zavorth:capabilities:list'),
    get: (id: string) => ipcRenderer.invoke('zavorth:capabilities:get', id),
    setActive: (payload: { capabilityId: string; enabled: boolean }) =>
      ipcRenderer.invoke('zavorth:capabilities:set-active', payload),
    testSandbox: (payload: { capabilityId: string; parameters: Record<string, unknown> }) =>
      ipcRenderer.invoke('zavorth:capabilities:test-sandbox', payload),
    synthesizeSkill: (payload: { name: string; description: string; instructions: string }) =>
      ipcRenderer.invoke('zavorth:capabilities:synthesize-skill', payload)
  },
  localization: {
    translate: (payload: { locale: string; entries: Record<string, string> }) =>
      ipcRenderer.invoke('zavorth:localization:translate', payload)
  },
  sessionBundles: {
    exportBundle: (payload: { bundleData: unknown; targetPath?: string }) =>
      ipcRenderer.invoke('zavorth:session:export-bundle', payload),
    importBundle: (payload?: { sourcePath?: string }) =>
      ipcRenderer.invoke('zavorth:session:import-bundle', payload)
  },
  offlineQueue: {
    listJobs: (payload?: { sessionId?: string }) =>
      ipcRenderer.invoke('zavorth:queue:list-jobs', payload),
    enqueueJob: (payload: { sessionId: string; prompt: string; turnIndex?: number }) =>
      ipcRenderer.invoke('zavorth:queue:enqueue-job', payload),
    updateJobStatus: (payload: { jobId: string; status: 'syncing' | 'delivered' | 'failed'; error?: string }) =>
      ipcRenderer.invoke('zavorth:queue:update-job-status', payload),
    retryJob: (payload: { jobId: string }) =>
      ipcRenderer.invoke('zavorth:queue:retry-job', payload),
    clearJobs: (payload?: { sessionId?: string; onlyCompleted?: boolean }) =>
      ipcRenderer.invoke('zavorth:queue:clear-jobs', payload)
  },
  tokenomics: {
    recordTurn: (payload: { turn: unknown }) =>
      ipcRenderer.invoke('zavorth:tokenomics:record-turn', payload),
    getSessionSummary: (payload: { sessionId: string }) =>
      ipcRenderer.invoke('zavorth:tokenomics:get-session-summary', payload),
    getModelRates: (payload: { model: string }) =>
      ipcRenderer.invoke('zavorth:tokenomics:get-model-rates', payload),
    setModelRates: (payload: {
      model: string
      rates: {
        inputPerMillionUsd: number
        outputPerMillionUsd: number
        cacheReadPerMillionUsd?: number
        contextWindowTokens?: number
      }
    }) => ipcRenderer.invoke('zavorth:tokenomics:set-model-rates', payload)
  },
  radar: {
    probeProvider: (payload: { providerId: string; timeoutMs?: number }) =>
      ipcRenderer.invoke('zavorth:radar:probe-provider', payload),
    getSnapshots: () =>
      ipcRenderer.invoke('zavorth:radar:get-snapshots'),
    probeAll: (payload?: { providerIds?: string[]; timeoutMs?: number }) =>
      ipcRenderer.invoke('zavorth:radar:probe-all', payload)
  },
  modelFolders: {
    list: () =>
      ipcRenderer.invoke('zavorth:model-folders:list'),
    save: (payload: { folder: unknown }) =>
      ipcRenderer.invoke('zavorth:model-folders:save', payload),
    delete: (payload: { id: string }) =>
      ipcRenderer.invoke('zavorth:model-folders:delete', payload),
    assignModel: (payload: { folderId: string; modelId: string }) =>
      ipcRenderer.invoke('zavorth:model-folders:assign-model', payload),
    unassignModel: (payload: { folderId: string; modelId: string }) =>
      ipcRenderer.invoke('zavorth:model-folders:unassign-model', payload)
  },
  bots: {
    list: () => ipcRenderer.invoke('zavorth:bots:list'),
    get: (id: string) => ipcRenderer.invoke('zavorth:bots:get', id),
    save: (persona: unknown) => ipcRenderer.invoke('zavorth:bots:save', persona),
    delete: (id: string) => ipcRenderer.invoke('zavorth:bots:delete', id),
    synthesize: (request: { userIntent: string; requestedId?: string }) =>
      ipcRenderer.invoke('zavorth:bots:synthesize', request)
  },
  themes: {
    fetchMarketplace: id => ipcRenderer.invoke('zavorth:vscode-theme:fetch', id),
    searchMarketplace: query => ipcRenderer.invoke('zavorth:vscode-theme:search', query)
  },
  // Find-in-page (Ctrl/Cmd+F): delegates to Electron's
  // webContents.findInPage on the IPC sender's window so a Cmd+F pressed
  // in a secondary session window searches THAT window, not the primary.
  // `onFoundInPage` returns the unsubscribe fn; the renderer wires it via
  // `initFindInPageListener` in store/find-in-page.ts and tears it down
  // when the FindBar unmounts.
  findInPage: (query, options) => ipcRenderer.invoke('zavorth:find-in-page', query, options),
  stopFindInPage: () => ipcRenderer.invoke('zavorth:stop-find-in-page'),
  onFoundInPage: callback => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('zavorth:found-in-page', listener)

    return () => ipcRenderer.removeListener('zavorth:found-in-page', listener)
  },
  // Main-process `before-input-event` forwards Ctrl/Cmd+F here so renderer
  // can open the FindBar even when the GTK compositor has already grabbed
  // the chord at the windowing layer.
  onOpenFindBarRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('zavorth:open-find-bar', listener)

    return () => ipcRenderer.removeListener('zavorth:open-find-bar', listener)
  }
}

contextBridge.exposeInMainWorld('zavorthDesktop', desktopBridge)
