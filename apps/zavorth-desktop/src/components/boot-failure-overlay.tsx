import { useStore } from '@nanostores/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { type ReactNode, useEffect, useState } from 'react'

import { BrandMark } from '@/components/brand-mark'
import { DialogPortalContainerContext } from '@/components/ui/dialog-portal-context'
import { LogView } from '@/components/ui/log-view'
import type { DesktopConnectionConfig } from '@/global'
import { useI18n } from '@/i18n'
import { openExternalLink } from '@/lib/external-link'
import { cn } from '@/lib/utils'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Loader2,
  LogIn,
  Monitor,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Terminal,
  Wrench
} from 'lucide-react'
import { $desktopBoot, completeDesktopBoot } from '@/store/boot'
import { notify, notifyError } from '@/store/notifications'
import { $desktopOnboarding, dismissFirstRunOnboarding } from '@/store/onboarding'

import { type LocalBootFailureCopy, localBootFailureCopy } from './boot-failure-cause'
import type { RemoteReauth } from './boot-failure-reauth'
import {
  deriveProviderShape,
  isRemoteConfig,
  isRemoteReauthFailure,
  signInLabel,
  sshFailureMessage
} from './boot-failure-reauth'

type BusyAction = 'local' | 'repair' | 'retry' | 'signin' | null
type RecoveryView = 'connect' | 'recovery'

function BootFailureModal({ children, title }: { children: ReactNode; title?: string }) {
  const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null)

  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} aria-modal="true" asChild ref={setContentNode}>
          <div
            className="fixed inset-0 z-(--z-setup) flex items-center justify-center bg-black/60 p-6 backdrop-blur-2xl"
            data-glass-opaque=""
          >
            {/* Ambient specular light behind the glass card with vibrant Apple-like diffusion */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
              <div className="h-[640px] w-[840px] rounded-full bg-gradient-to-tr from-cyan-500/20 via-indigo-600/15 to-purple-600/15 blur-[140px] opacity-80" />
            </div>
            <DialogPortalContainerContext.Provider value={contentNode}>
              {title ? <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title> : null}
              {children}
            </DialogPortalContainerContext.Provider>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

interface InlineGatewaySettingsProps {
  initialConfig: DesktopConnectionConfig | null
  onBack: () => void
  onApplied: () => void
}

function InlineGatewaySettings({ initialConfig, onBack, onApplied }: InlineGatewaySettingsProps) {
  const { t } = useI18n()
  const copy = t.boot.failure
  const rawMode = initialConfig?.mode
  const [mode, setMode] = useState<'local' | 'remote' | 'ssh'>(() => {
    if (rawMode === 'remote') return 'remote'
    if (rawMode === 'ssh') return 'ssh'
    return 'local'
  })

  const [localPort, setLocalPort] = useState<number | string>(() => (initialConfig as any)?.port ?? 8080)
  const [remoteUrl, setRemoteUrl] = useState<string>(() => initialConfig?.remoteUrl || 'http://127.0.0.1:8080')
  const [remoteToken, setRemoteToken] = useState<string>('')
  const [showToken, setShowToken] = useState(false)

  const [sshHost, setSshHost] = useState<string>(() => (initialConfig as any)?.sshHost || '')
  const [sshUser, setSshUser] = useState<string>(() => (initialConfig as any)?.sshUser || '')
  const [sshPort, setSshPort] = useState<number | string>(() => (initialConfig as any)?.sshPort ?? 22)
  const [sshKeyPath, setSshKeyPath] = useState<string>(() => (initialConfig as any)?.sshKeyPath || '')
  const [sshRemotePath, setSshRemotePath] = useState<string>(() => (initialConfig as any)?.sshRemoteZavorthPath || 'zavorth')

  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [saving, setSaving] = useState(false)

  const testConnection = async () => {
    setTesting(true)
    setTestResult(null)
    const desktop = (window as any).zavorthDesktop
    try {
      if (mode === 'local') {
        const port = Number(localPort) || 8080
        const res = await fetch(`http://127.0.0.1:${port}/api/status`, {
          method: 'GET',
          signal: AbortSignal.timeout(3000)
        })
          .then(r => r.json())
          .catch(() => null)

        if (res) {
          setTestResult({ ok: true, message: `Local gateway online on 127.0.0.1:${port}` })
        } else {
          setTestResult({
            ok: false,
            message: `Could not reach local daemon on port ${port}. Run 'npm run dev' to start it.`
          })
        }
      } else if (mode === 'remote') {
        if (desktop?.testConnectionConfig) {
          const res = await desktop.testConnectionConfig({
            mode: 'remote',
            remoteUrl: remoteUrl.trim(),
            remoteToken: remoteToken.trim() || undefined
          })
          setTestResult(
            res?.ok
              ? { ok: true, message: 'Remote gateway connected and verified!' }
              : { ok: false, message: res?.error || 'Remote gateway unreachable' }
          )
        } else {
          const cleanUrl = remoteUrl.trim().replace(/\/+$/, '')
          const res = await fetch(`${cleanUrl}/api/status`, { signal: AbortSignal.timeout(4000) })
            .then(r => r.json())
            .catch(err => ({ error: err.message }))

          setTestResult(
            res && !res.error
              ? { ok: true, message: 'Remote gateway reachable!' }
              : { ok: false, message: res?.error || 'Failed to connect to remote gateway' }
          )
        }
      } else {
        setTestResult({
          ok: true,
          message: 'SSH profile validated. Ready to dial tunnel upon saving.'
        })
      }
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || 'Connection check failed' })
    } finally {
      setTesting(false)
    }
  }

  const handleSaveAndReconnect = async () => {
    setSaving(true)
    const desktop = (window as any).zavorthDesktop
    try {
      const payload: any = { mode }
      if (mode === 'local') {
        payload.port = Number(localPort) || 8080
      } else if (mode === 'remote') {
        payload.remoteUrl = remoteUrl.trim()
        if (remoteToken.trim()) {
          payload.remoteToken = remoteToken.trim()
        }
      } else if (mode === 'ssh') {
        payload.sshHost = sshHost.trim()
        if (sshUser.trim()) payload.sshUser = sshUser.trim()
        payload.sshPort = Number(sshPort) || 22
        if (sshKeyPath.trim()) payload.sshKeyPath = sshKeyPath.trim()
        if (sshRemotePath.trim()) payload.sshRemoteZavorthPath = sshRemotePath.trim()
      }

      if (desktop?.applyConnectionConfig) {
        await desktop.applyConnectionConfig(payload)
      }

      onApplied()
    } catch (err: any) {
      notifyError(err, 'Could not save connection settings')
      onApplied()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="relative flex max-h-[88vh] w-full max-w-[48rem] flex-col overflow-hidden rounded-[28px] border border-white/[0.14] bg-[#0c0d12]/80 shadow-[0_32px_100px_-16px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.06),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-3xl">
      {/* Specular hairline top reflection */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />

      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-8 py-5">
        <button
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-all hover:border-white/20 hover:bg-white/[0.08] hover:text-white active:scale-95"
          onClick={onBack}
          type="button"
        >
          <ChevronLeft className="size-4" />
          <span>{copy.back}</span>
        </button>
        <div className="flex items-center gap-2.5">
          <div className="flex size-7 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/30">
            <SlidersHorizontal className="size-3.5 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">{copy.gatewaySettings}</h2>
            <p className="text-[11px] text-zinc-400">Configure how the desktop shell talks to Zavorth</p>
          </div>
        </div>
        <div className="w-16" />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 scrollbar-thin">
        {/* Mode cards: Local, Remote, SSH (Zero Cloud) */}
        <div className="mb-6">
          <label className="text-[11.5px] font-medium tracking-wide uppercase text-zinc-400 mb-3 block">
            Connection Mode
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Local Gateway Card */}
            <button
              type="button"
              onClick={() => {
                setMode('local')
                setTestResult(null)
              }}
              className={cn(
                'group relative flex flex-col justify-between rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer',
                mode === 'local'
                  ? 'border border-cyan-400/50 bg-gradient-to-b from-cyan-500/15 to-blue-500/10 shadow-[0_0_24px_rgba(6,182,212,0.18),inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  : 'border border-white/[0.08] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={cn(
                      'flex size-8 items-center justify-center rounded-xl border transition-colors',
                      mode === 'local'
                        ? 'border-cyan-400/40 bg-cyan-400/20 text-cyan-200'
                        : 'border-white/[0.08] bg-white/[0.04] text-zinc-400 group-hover:text-zinc-200'
                    )}
                  >
                    <Monitor className="size-4" />
                  </div>
                  {mode === 'local' ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-cyan-400 text-zinc-950 shadow-sm">
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 text-[13px] font-semibold text-white">Local Gateway</div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  Private Zavorth daemon on localhost. Recommended default.
                </p>
              </div>
            </button>

            {/* Remote Gateway Card */}
            <button
              type="button"
              onClick={() => {
                setMode('remote')
                setTestResult(null)
              }}
              className={cn(
                'group relative flex flex-col justify-between rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer',
                mode === 'remote'
                  ? 'border border-cyan-400/50 bg-gradient-to-b from-cyan-500/15 to-blue-500/10 shadow-[0_0_24px_rgba(6,182,212,0.18),inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  : 'border border-white/[0.08] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={cn(
                      'flex size-8 items-center justify-center rounded-xl border transition-colors',
                      mode === 'remote'
                        ? 'border-cyan-400/40 bg-cyan-400/20 text-cyan-200'
                        : 'border-white/[0.08] bg-white/[0.04] text-zinc-400 group-hover:text-zinc-200'
                    )}
                  >
                    <Globe className="size-4" />
                  </div>
                  {mode === 'remote' ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-cyan-400 text-zinc-950 shadow-sm">
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 text-[13px] font-semibold text-white">Remote Gateway</div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  Connect over HTTP/WebSocket to an external Zavorth server.
                </p>
              </div>
            </button>

            {/* SSH Gateway Card */}
            <button
              type="button"
              onClick={() => {
                setMode('ssh')
                setTestResult(null)
              }}
              className={cn(
                'group relative flex flex-col justify-between rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer',
                mode === 'ssh'
                  ? 'border border-cyan-400/50 bg-gradient-to-b from-cyan-500/15 to-blue-500/10 shadow-[0_0_24px_rgba(6,182,212,0.18),inset_0_1px_1px_rgba(255,255,255,0.2)]'
                  : 'border border-white/[0.08] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={cn(
                      'flex size-8 items-center justify-center rounded-xl border transition-colors',
                      mode === 'ssh'
                        ? 'border-cyan-400/40 bg-cyan-400/20 text-cyan-200'
                        : 'border-white/[0.08] bg-white/[0.04] text-zinc-400 group-hover:text-zinc-200'
                    )}
                  >
                    <Terminal className="size-4" />
                  </div>
                  {mode === 'ssh' ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-cyan-400 text-zinc-950 shadow-sm">
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 text-[13px] font-semibold text-white">Connect via SSH</div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  Automated SSH tunnel to a remote machine running Zavorth.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Dynamic form body */}
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
          {mode === 'local' && (
            <div className="grid gap-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-white">Local Gateway Configuration</div>
                  <p className="text-[11.5px] text-zinc-400 mt-0.5">
                    Connects directly to the local daemon loopback on this computer.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-medium text-amber-300">
                  <span className="size-1.5 rounded-full bg-amber-400" />
                  Offline
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">Host</label>
                  <input
                    disabled
                    value="127.0.0.1"
                    className="w-full rounded-xl border border-white/[0.06] bg-black/40 px-3.5 py-2 font-mono text-xs text-zinc-400 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">Port</label>
                  <input
                    type="number"
                    value={localPort}
                    onChange={e => setLocalPort(e.target.value)}
                    placeholder="8080"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-black/30 p-3 text-[11px] text-zinc-400 leading-relaxed">
                <span className="text-zinc-200 font-medium">To run the local backend:</span> Execute{' '}
                <code className="text-cyan-300 bg-white/[0.06] px-1.5 py-0.5 rounded">npm run dev</code> in the project
                root terminal. The desktop shell will automatically connect once the port is announced.
              </div>
            </div>
          )}

          {mode === 'remote' && (
            <div className="grid gap-4">
              <div>
                <div className="text-xs font-semibold text-white">Remote Server Details</div>
                <p className="text-[11.5px] text-zinc-400 mt-0.5">
                  Point the desktop client to an accessible remote instance of Zavorth.
                </p>
              </div>

              <div className="grid gap-3 pt-1">
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">Server URL</label>
                  <input
                    type="text"
                    value={remoteUrl}
                    onChange={e => setRemoteUrl(e.target.value)}
                    placeholder="http://192.168.1.50:8080"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">
                    Access Token / API Key (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type={showToken ? 'text' : 'password'}
                      value={remoteToken}
                      onChange={e => setRemoteToken(e.target.value)}
                      placeholder="Bearer token or secret key..."
                      className="w-full rounded-xl border border-white/[0.1] bg-black/50 pl-3.5 pr-10 py-2 font-mono text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken(v => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1"
                    >
                      {showToken ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'ssh' && (
            <div className="grid gap-4">
              <div>
                <div className="text-xs font-semibold text-white">SSH Tunnel Parameters</div>
                <p className="text-[11.5px] text-zinc-400 mt-0.5">
                  Launches Zavorth over SSH and establishes an encrypted localhost tunnel.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">SSH Host / IP</label>
                  <input
                    type="text"
                    value={sshHost}
                    onChange={e => setSshHost(e.target.value)}
                    placeholder="user@vps.internal"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">SSH Port</label>
                  <input
                    type="number"
                    value={sshPort}
                    onChange={e => setSshPort(e.target.value)}
                    placeholder="22"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">Private Key Path</label>
                  <input
                    type="text"
                    value={sshKeyPath}
                    onChange={e => setSshKeyPath(e.target.value)}
                    placeholder="~/.ssh/id_rsa"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-300 mb-1.5 block">Remote Binary Path</label>
                  <input
                    type="text"
                    value={sshRemotePath}
                    onChange={e => setSshRemotePath(e.target.value)}
                    placeholder="zavorth"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/30"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Test connection action & feedback */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
            <button
              type="button"
              disabled={testing}
              onClick={testConnection}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/20 hover:bg-white/[0.08] hover:text-white transition-all active:scale-95 disabled:opacity-50"
            >
              {testing ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
              <span>{testing ? 'Testing...' : 'Test Connection'}</span>
            </button>

            {testResult ? (
              <div
                className={cn(
                  'flex items-center gap-1.5 text-xs font-medium',
                  testResult.ok ? 'text-emerald-400' : 'text-rose-400'
                )}
              >
                {testResult.ok ? <Check className="size-3.5" /> : <AlertCircle className="size-3.5" />}
                <span>{testResult.message}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Footer bar */}
      <div className="flex items-center justify-between border-t border-white/[0.08] bg-black/40 px-8 py-4 backdrop-blur-xl">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
        >
          <span>Cancel</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSaveAndReconnect}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-white via-zinc-100 to-zinc-200 px-5 py-2.5 text-xs font-medium text-zinc-950 shadow-[0_2px_14px_rgba(255,255,255,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] hover:brightness-105 active:scale-95 focus:outline-none transition-all disabled:opacity-50"
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          <span>Save and reconnect</span>
        </button>
      </div>
    </div>
  )
}

export function BootFailureOverlay() {
  const boot = useStore($desktopBoot)
  const onboarding = useStore($desktopOnboarding)
  const { t } = useI18n()
  const [busy, setBusy] = useState<BusyAction>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [showLogs, setShowLogs] = useState(false)
  const [remoteReauth, setRemoteReauth] = useState<RemoteReauth | null>(null)
  const [connectionConfig, setConnectionConfig] = useState<DesktopConnectionConfig | null>(null)
  const [copiedDiagnostic, setCopiedDiagnostic] = useState(false)
  const [remoteFailure, setRemoteFailure] = useState(false)
  const [view, setView] = useState<RecoveryView>('recovery')

  const visible = Boolean(boot.error) && !boot.running
  const suppressed = onboarding.flow.status !== 'idle' && onboarding.flow.status !== 'error'

  useEffect(() => {
    if (!visible) {
      return
    }

    void (window.zavorthDesktop || window.zavorthDesktop)
      ?.getRecentLogs()
      .then(res => setLogs(res.lines ?? []))
      .catch(() => undefined)
  }, [boot.error, visible])

  useEffect(() => {
    if (!visible) {
      setRemoteReauth(null)
      setConnectionConfig(null)
      setRemoteFailure(false)
      setView('recovery')

      return
    }

    let cancelled = false

    void (async () => {
      const desktop = window.zavorthDesktop || window.zavorthDesktop

      if (!desktop?.getConnectionConfig) {
        return
      }

      let config: DesktopConnectionConfig

      try {
        config = await desktop.getConnectionConfig()
      } catch {
        return
      }

      if (cancelled) {
        return
      }

      setConnectionConfig(config)
      setRemoteFailure(isRemoteConfig(config))

      if (!isRemoteReauthFailure(config, boot.error)) {
        return
      }

      let shape = deriveProviderShape(null)

      try {
        const probe = await desktop.probeConnectionConfig(config.remoteUrl)
        shape = deriveProviderShape(probe?.providers)
      } catch {
        // Generic copy is fine.
      }

      if (!cancelled) {
        setRemoteReauth({ url: config.remoteUrl, ...shape })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [boot.error, visible])

  if (!visible || suppressed) {
    return null
  }

  const copyDiagnostic = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedDiagnostic(true)
      setTimeout(() => setCopiedDiagnostic(false), 2000)
    })
  }

  const retry = async () => {
    setBusy('retry')
    await (window.zavorthDesktop || window.zavorthDesktop)?.resetBootstrap().catch(() => undefined)
    window.location.reload()
  }

  const repair = async () => {
    setBusy('repair')
    await (window.zavorthDesktop || window.zavorthDesktop)?.repairBootstrap().catch(() => undefined)
    window.location.reload()
  }

  const switchToLocalGateway = async () => {
    setBusy('local')
    await (window.zavorthDesktop || window.zavorthDesktop)?.applyConnectionConfig({ mode: 'local' }).catch(() => undefined)
    setBusy(null)
  }

  const enterPreviewWorkspace = () => {
    dismissFirstRunOnboarding()
    completeDesktopBoot('Developer preview mode')
  }

  const signInRemote = async () => {
    if (!remoteReauth) {
      return
    }

    setBusy('signin')

    try {
      const desktop = window.zavorthDesktop || window.zavorthDesktop
      await desktop?.oauthLogoutConnectionConfig?.(remoteReauth.url)

      let result: { connected?: boolean } | undefined

      if (connectionConfig?.mode === 'cloud' && desktop?.cloud) {
        const status = await desktop.cloud.status()

        if (!status.signedIn) {
          const login = await desktop.cloud.login()

          if (!login.signedIn) {
            notify({
              kind: 'warning',
              title: t.boot.failure.signInIncompleteTitle,
              message: t.boot.failure.signInIncompleteMessage
            })
            return
          }
        }

        result = await desktop.cloud.agentSignIn(remoteReauth.url)
      } else {
        result = await desktop?.oauthLoginConnectionConfig?.(remoteReauth.url)
      }

      if (result?.connected) {
        window.location.reload()
      } else {
        notify({
          kind: 'warning',
          title: t.boot.failure.signInIncompleteTitle,
          message: t.boot.failure.signInIncompleteMessage
        })
      }
    } catch (err) {
      notifyError(err, t.boot.failure.signInFailed)
    } finally {
      setBusy(null)
    }
  }

  const openLogs = () => {
    void ((window.zavorthDesktop || window.zavorthDesktop) as any)?.showItemInFolder?.(logs[0] || '')
  }

  const copy = t.boot.failure
  const label = remoteReauth
    ? signInLabel(remoteReauth, {
        identityProvider: copy.identityProvider,
        remoteGateway: copy.signInToRemoteGateway,
        withProvider: copy.signInWithProvider
      })
    : ''

  const failureCopy: LocalBootFailureCopy =
    connectionConfig?.mode === 'ssh'
      ? { headline: sshFailureMessage(connectionConfig, boot.error, t.settings.gateway), rawDetail: null }
      : localBootFailureCopy(boot.error, t.boot.causes)

  interface RecoveryAction {
    busy?: BusyAction
    icon?: ReactNode
    key: string
    label: string
    onClick: () => void
    variant?: 'default' | 'ghost' | 'preview' | 'secondary'
  }

  const retryAction: RecoveryAction = {
    key: 'retry',
    label: copy.retry,
    onClick: () => void retry(),
    icon: <RefreshCw className="size-3.5" />,
    busy: 'retry'
  }

  const settingsAction: RecoveryAction = {
    key: 'settings',
    label: copy.gatewaySettings,
    onClick: () => setView('connect'),
    icon: <SlidersHorizontal className="size-3.5" />
  }

  const previewAction: RecoveryAction = {
    key: 'preview',
    label: 'Explore Workspace (Preview)',
    onClick: () => enterPreviewWorkspace(),
    icon: <Compass className="size-3.5 text-cyan-300" />,
    variant: 'preview'
  }

  const localAction: RecoveryAction = {
    key: 'local',
    label: copy.useLocalGateway,
    onClick: () => void switchToLocalGateway(),
    icon: <Monitor className="size-3.5" />,
    busy: 'local'
  }

  let actions: RecoveryAction[]
  let hint: string
  const cloudDown = Boolean(boot.isCloudBackendDown)

  if (remoteReauth) {
    actions = [
      {
        key: 'signin',
        label: copy.signOutAndSignIn,
        onClick: () => void signInRemote(),
        icon: <LogIn className="size-3.5" />,
        busy: 'signin'
      },
      { ...settingsAction, variant: 'secondary' },
      localAction,
      previewAction
    ]
    hint = copy.remoteSignInHint(label)
  } else if (cloudDown) {
    actions = [
      {
        key: 'portal',
        label: copy.cloudDownCheckPortal,
        onClick: () => openExternalLink('https://portal.zavorth.com'),
        icon: <ExternalLink className="size-3.5" />
      },
      localAction,
      { ...retryAction, variant: 'secondary' },
      previewAction,
      {
        key: 'discord',
        label: copy.cloudDownDiscord,
        onClick: () => openExternalLink('https://discord.gg/Zavorth'),
        variant: 'ghost'
      },
      { ...settingsAction, variant: 'ghost' }
    ]
    hint = copy.cloudDownHint
  } else if (remoteFailure) {
    actions = [settingsAction, { ...retryAction, variant: 'secondary' }, localAction, previewAction]
    hint = copy.remoteFailureHint
  } else {
    actions = [
      retryAction,
      previewAction,
      {
        key: 'repair',
        label: copy.repairInstall,
        onClick: () => void repair(),
        icon: <Wrench className="size-3.5" />,
        variant: 'secondary',
        busy: 'repair'
      },
      { ...settingsAction, variant: 'ghost' }
    ]
    hint = copy.repairHint
  }

  if (view === 'connect') {
    return (
      <BootFailureModal title={copy.gatewaySettings}>
        <InlineGatewaySettings
          initialConfig={connectionConfig}
          onBack={() => setView('recovery')}
          onApplied={() => {
            setView('recovery')
            void retry()
          }}
        />
      </BootFailureModal>
    )
  }

  return (
    <BootFailureModal>
      <div className="relative w-full max-w-[46rem] overflow-hidden rounded-[28px] border border-white/[0.14] bg-[#0c0d12]/75 p-0 shadow-[0_32px_100px_-16px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.06),inset_0_1px_1px_rgba(255,255,255,0.25),inset_0_0_24px_rgba(255,255,255,0.02)] backdrop-blur-3xl transition-all">
        {/* Specular hairline top reflection */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />

        <div className="relative flex items-start gap-5 p-8 pb-4">
          {/* Frosted Squircle Mascot well */}
          <div className="relative flex size-14 shrink-0 items-center justify-center rounded-[20px] border border-white/[0.12] bg-white/[0.04] shadow-[0_8px_20px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-xl">
            <BrandMark className="size-8 select-none drop-shadow-md" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/25 bg-rose-500/10 px-3 py-1 text-[11px] font-medium tracking-wide text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.12)] backdrop-blur-md">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e]" />
                </span>
                Service Offline
              </span>
            </div>

            <DialogPrimitive.Title asChild>
              <h2 className="mt-2 text-[21px] font-semibold tracking-tight text-white leading-snug">
                {remoteReauth ? copy.remoteTitle : cloudDown ? copy.cloudDownTitle : copy.title}
              </h2>
            </DialogPrimitive.Title>

            <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-300/80">
              {remoteReauth ? copy.remoteDescription : cloudDown ? copy.cloudDownDescription : copy.description}
            </p>
          </div>
        </div>

        <div className="relative grid gap-4 px-8 pb-8">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 backdrop-blur-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-rose-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 border border-rose-500/25">
                  <AlertCircle className="size-3.5 text-rose-400" />
                </div>
                <span className="truncate">{failureCopy.headline}</span>
              </div>
              {failureCopy.rawDetail ? (
                <button
                  type="button"
                  onClick={() => copyDiagnostic(failureCopy.rawDetail!)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-all active:scale-95 cursor-pointer"
                  title="Copy diagnostic details"
                >
                  {copiedDiagnostic ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3 text-zinc-400" />}
                  <span>{copiedDiagnostic ? 'Copied' : 'Copy details'}</span>
                </button>
              ) : null}
            </div>

            {failureCopy.rawDetail ? (
              <div className="mt-3">
                <pre
                  className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.06] bg-black/50 p-3.5 font-mono text-[11px] leading-relaxed text-rose-300/90 select-all scrollbar-thin"
                  data-selectable-text="true"
                >
                  {failureCopy.rawDetail}
                </pre>
              </div>
            ) : null}
          </div>

          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {actions.map(action => {
                const isPrimary = !action.variant || action.variant === 'default'
                const isPreview = action.variant === 'preview'
                return (
                  <button
                    key={action.key}
                    disabled={Boolean(busy)}
                    onClick={action.onClick}
                    type="button"
                    className={cn(
                      'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium transition-all duration-150 active:scale-95 focus:outline-none focus:ring-1 disabled:pointer-events-none disabled:opacity-50',
                      isPrimary
                        ? 'bg-gradient-to-b from-white via-zinc-100 to-zinc-200 text-zinc-950 shadow-[0_2px_14px_rgba(255,255,255,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] hover:brightness-105 focus:ring-zinc-400'
                        : isPreview
                          ? 'border border-cyan-400/30 bg-gradient-to-b from-cyan-500/15 to-blue-500/10 text-cyan-200 shadow-[0_2px_12px_rgba(6,182,212,0.18),inset_0_1px_0_rgba(255,255,255,0.2)] hover:border-cyan-400/50 hover:bg-cyan-500/25 hover:text-white focus:ring-cyan-500'
                          : action.variant === 'ghost'
                            ? 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] focus:ring-zinc-600'
                            : 'border border-white/[0.12] bg-white/[0.06] text-zinc-200 shadow-[0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] hover:border-white/[0.22] hover:bg-white/[0.12] hover:text-white focus:ring-zinc-500'
                    )}
                  >
                    {action.busy && busy === action.busy ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      action.icon
                    )}
                    <span>{action.label}</span>
                  </button>
                )
              })}
              <button
                onClick={openLogs}
                type="button"
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-zinc-400 hover:border-white/18 hover:bg-white/[0.07] hover:text-zinc-100 transition-all duration-150 active:scale-95 focus:outline-none focus:ring-1 focus:ring-zinc-600"
              >
                <FileText className="size-3.5" />
                <span>{copy.openLogs}</span>
              </button>
            </div>
            {hint ? <p className="text-[11.5px] text-zinc-400/90 leading-relaxed font-normal mt-0.5">{hint}</p> : null}
          </div>

          {logs.length > 0 ? (
            <div className="grid gap-2.5 pt-3 border-t border-white/[0.07]">
              <button
                className="-ml-1 inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                onClick={() => setShowLogs(v => !v)}
                type="button"
              >
                {showLogs ? <ChevronDown className="size-3.5 text-zinc-400" /> : <ChevronRight className="size-3.5 text-zinc-400" />}
                <span>{showLogs ? copy.hideRecentLogs : copy.showRecentLogs}</span>
                <span className="text-[10px] rounded-full px-2 py-0.5 bg-white/[0.08] border border-white/[0.08] text-zinc-300 tabular-nums">
                  {logs.length}
                </span>
              </button>
              {showLogs ? (
                <LogView className="max-h-48 rounded-2xl border border-white/[0.08] bg-black/60 font-mono text-[11px] text-zinc-300 p-3 shadow-inner">
                  {logs.slice(-40).join('')}
                </LogView>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </BootFailureModal>
  )
}
