import { useStore } from '@nanostores/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { type ComponentProps, lazy, type ReactNode, Suspense, useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { BrandMark } from '@/components/brand-mark'
import { DialogPortalContainerContext } from '@/components/ui/dialog-portal-context'
import { Loader } from '@/components/ui/loader'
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
  FileText,
  Loader2,
  LogIn,
  RefreshCw,
  SlidersHorizontal,
  Wrench
} from 'lucide-react'
import { $desktopBoot, completeDesktopBoot } from '@/store/boot'
import { notify, notifyError } from '@/store/notifications'
import { $desktopOnboarding } from '@/store/onboarding'

import { type LocalBootFailureCopy, localBootFailureCopy } from './boot-failure-cause'
import type { RemoteReauth } from './boot-failure-reauth'
import {
  deriveProviderShape,
  isRemoteConfig,
  isRemoteReauthFailure,
  signInLabel,
  sshFailureMessage
} from './boot-failure-reauth'

// The recovery "Gateway settings" view embeds the real Settings → Gateway panel
// (identical URL/auth/test/save controls — no parallel form to drift). Lazy so
// it stays out of the always-mounted overlay's bundle until opened.
const GatewaySettings = lazy(() =>
  import('@/app/settings/gateway-settings').then(module => ({ default: module.GatewaySettings }))
)

type BusyAction = 'local' | 'repair' | 'retry' | 'signin' | null
type RecoveryView = 'connect' | 'recovery'

// Recovery surface for a hard boot failure (gateway never came up, backend
// exited during startup, bootstrap latched, …). Without this the app shell
// renders dead — "gateway offline", no composer, only a toast — with no way
// to retry, repair the install, switch the gateway, or find the logs.
function BootFailureModal({ children, title }: { children: ReactNode; title?: string }) {
  const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null)

  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} aria-modal="true" asChild ref={setContentNode}>
          <div
            className="fixed inset-0 z-(--z-setup) flex items-center justify-center bg-black/60 p-6 backdrop-blur-2xl"
            // Masks the whole app on boot failure — must stay filled under window
            // glass. Contract: `[data-glass-opaque]` in styles.css.
            data-glass-opaque=""
          >
            {/* Ambient specular light behind the glass card */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
              <div className="h-[520px] w-[680px] rounded-full bg-gradient-to-tr from-indigo-500/15 via-purple-500/10 to-sky-500/10 blur-[120px] opacity-75" />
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
  // A remote/cloud backend that failed to boot is fixable from gateway settings,
  // so the escape hatch earns emphasis (local failures keep it as a quiet ghost).
  const [remoteFailure, setRemoteFailure] = useState(false)
  // Swap the card body to the embedded Gateway settings panel in place of routing
  // to the full Settings page (keeps the user on the recovery surface, no z-index
  // juggling, no second connection form to maintain).
  const [view, setView] = useState<RecoveryView>('recovery')

  const visible = Boolean(boot.error) && !boot.running
  // While first-run onboarding owns the picker/flow we let it surface its own
  // progress; the recovery overlay is for hard failures, which it covers via a
  // higher z-index regardless of onboarding state.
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

  // Resolve whether this boot failure is a remote-gateway reauth so we can
  // offer the actionable "Sign in" path instead of the local-only recovery
  // buttons. Runs whenever the overlay becomes visible.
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

      // Best-effort probe for the provider shape so the button copy matches
      // what the user will see in the login window (password form vs OAuth
      // redirect). Probe failure just keeps the generic copy.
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
    // Soft apply: tears down the primary and re-dials in place (shell stays).
    await (window.zavorthDesktop || window.zavorthDesktop)?.applyConnectionConfig({ mode: 'local' }).catch(() => undefined)
    setBusy(null)
  }

  const enterPreviewWorkspace = () => {
    completeDesktopBoot('Developer preview mode')
  }

  // Clear this gateway's stale auth first, then re-establish it through the
  // connection's owning login flow. Zavorth Cloud must reuse its portal session
  // and per-agent cascade; generic remote gateways use native/embedded OAuth.
  // Reload after success so boot mints a fresh ticket against the new session.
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
        result = await desktop?.oauthLoginConnectionConfig(remoteReauth.url)
      }

      if (result?.connected) {
        if (connectionConfig?.mode === 'cloud') {
          await desktop?.resetBootstrap().catch(() => undefined)
        }

        notify({ kind: 'success', title: t.boot.failure.signedInTitle, message: t.boot.failure.signedInMessage })
        window.location.reload()

        return
      }

      notify({
        kind: 'warning',
        title: t.boot.failure.signInIncompleteTitle,
        message: t.boot.failure.signInIncompleteMessage
      })
    } catch (err) {
      notifyError(err, t.boot.failure.signInFailed)
    } finally {
      setBusy(null)
    }
  }

  const openLogs = () => void (window.zavorthDesktop || window.zavorthDesktop)?.revealLogs().catch(() => undefined)
  const copy = t.boot.failure

  // SSH failures keep their own gloss; every other local failure is classified
  // into one plain sentence, raw output collapsed underneath (desktop-05).
  const failureCopy: LocalBootFailureCopy =
    connectionConfig?.mode === 'ssh'
      ? { headline: sshFailureMessage(connectionConfig, boot.error, t.settings.gateway), rawDetail: null }
      : localBootFailureCopy(boot.error, t.boot.causes)

  const label = signInLabel(remoteReauth, {
    identityProvider: copy.identityProvider,
    remoteGateway: copy.signInToRemoteGateway,
    withProvider: copy.signInWithProvider
  })

  // Recovery actions are shaped by the failure kind so the leading (primary)
  // button is the one that actually fixes it: Sign in for a lapsed remote
  // session, Connection settings for any other remote failure (local Retry /
  // Repair can't revive a dead remote — Repair is dropped there), Retry for a
  // local backend. Open logs is always appended.
  type RecoveryVariant = ComponentProps<typeof Button>['variant'] | 'preview'
  interface RecoveryAction {
    key: string
    label: string
    onClick: () => void
    icon?: ReactNode
    variant?: RecoveryVariant
    busy?: Exclude<BusyAction, null>
  }

  const settingsAction: RecoveryAction = {
    key: 'settings',
    label: copy.gatewaySettings,
    onClick: () => setView('connect'),
    icon: <SlidersHorizontal className="size-3.5" />
  }

  const retryAction: RecoveryAction = {
    key: 'retry',
    label: copy.retry,
    onClick: () => void retry(),
    icon: <RefreshCw className="size-3.5" />,
    busy: 'retry'
  }

  const previewAction: RecoveryAction = {
    key: 'preview',
    label: (copy as { previewWorkspace?: string }).previewWorkspace || 'Explore Workspace (Preview)',
    onClick: enterPreviewWorkspace,
    icon: <Compass className="size-3.5 text-cyan-300" />,
    variant: 'preview'
  }

  const localAction: RecoveryAction = {
    key: 'local',
    label: copy.useLocalGateway,
    onClick: () => void switchToLocalGateway(),
    variant: 'secondary',
    busy: 'local'
  }

  let actions: RecoveryAction[]
  let hint: string
  // The electron boot path flags a cloud backend-down (502/503/504) with
  // the structured isCloudBackendDown/statusCode it carries through boot
  // progress. When set, the recovery screen leads with the cloud-specific
  // guidance instead of the generic remote-failure copy.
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
    // A cloud agent is down — the user cannot restart the managed
    // instance and Repair is local-only. Lead with the paths that actually
    // resolve it: check the portal (status/instance controls), switch to the
    // local gateway, retry, or get support on Discord. Portal/Discord are
    // buttons (not URLs buried in the hint prose) so localized hints can't
    // drift the links.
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
    // Local failure: Use-local is redundant with Retry (both re-target local), so
    // it's dropped here; keep it for remote failures where it's the fall-back.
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
        <div className="relative flex max-h-[86vh] w-full max-w-[46rem] flex-col overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#0c0d12]/80 shadow-[0_32px_100px_-16px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.06),inset_0_1px_1px_rgba(255,255,255,0.25)] backdrop-blur-3xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          <button
            className="flex w-full items-center gap-2 px-7 pt-6 text-left text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            onClick={() => setView('recovery')}
            type="button"
          >
            <ChevronLeft className="size-4" />
            <span>{copy.back}</span>
          </button>
          <div className="min-h-0 flex-1 pt-3 pb-4">
            <Suspense fallback={<Loader className="mx-auto my-16 size-6 text-(--ui-text-tertiary)" />}>
              <GatewaySettings embedded />
            </Suspense>
          </div>
        </div>
      </BootFailureModal>
    )
  }

  return (
    <BootFailureModal>
      <div className="relative w-full max-w-[46rem] overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#0c0d12]/75 p-0 shadow-[0_32px_100px_-16px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.06),inset_0_1px_1px_rgba(255,255,255,0.25),inset_0_0_24px_rgba(255,255,255,0.02)] backdrop-blur-3xl transition-all">
        {/* Specular hairline top reflection */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
        {/* Subtle glass lighting overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.04] via-transparent to-black/20" />

        <div className="relative flex items-start gap-5 px-8 pt-8 pb-6">
          <div className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl border border-white/[0.16] bg-gradient-to-b from-white/[0.12] to-white/[0.02] p-2.5 shadow-[0_8px_24px_-4px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.35)] backdrop-blur-md">
            <BrandMark className="size-full select-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-all active:scale-95"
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
                className="-ml-1 inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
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
