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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  LogIn,
  RefreshCw,
  SlidersHorizontal,
  Wrench
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { $desktopBoot } from '@/store/boot'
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
            className="fixed inset-0 z-(--z-setup) flex items-center justify-center bg-black/75 p-6 backdrop-blur-xl"
            // Masks the whole app on boot failure — must stay filled under window
            // glass. Contract: `[data-glass-opaque]` in styles.css.
            data-glass-opaque=""
          >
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
  type RecoveryVariant = ComponentProps<typeof Button>['variant']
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
    icon: <AnimatedIcon name="RefreshCw" animated className="size-3.5" />,
    busy: 'retry'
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
      localAction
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
    actions = [settingsAction, { ...retryAction, variant: 'secondary' }, localAction]
    hint = copy.remoteFailureHint
  } else {
    // Local failure: Use-local is redundant with Retry (both re-target local), so
    // it's dropped here; keep it for remote failures where it's the fall-back.
    actions = [
      retryAction,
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
        <div className="flex max-h-[86vh] w-full max-w-[46rem] flex-col overflow-hidden rounded-[22px] border border-white/[0.08] bg-[#121418]/95 shadow-[0_25px_70px_rgba(0,0,0,0.7),inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-2xl">
          {/* Subtle back affordance (projects/overlay idiom): muted → foreground
              on hover, no divider. */}
          <button
            className="flex w-full items-center gap-1.5 px-6 pt-5 text-left text-xs text-(--ui-text-secondary) transition-colors hover:text-(--ui-text-primary)"
            onClick={() => setView('recovery')}
            type="button"
          >
            <ChevronLeft className="size-3.5" />
            <span>{copy.back}</span>
          </button>
          <div className="min-h-0 flex-1 pt-4">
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
      <div className="w-full max-w-[44rem] overflow-hidden rounded-[22px] border border-white/[0.08] bg-[#121418]/95 shadow-[0_25px_70px_rgba(0,0,0,0.7),inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-2xl">
        <div className="flex items-start gap-4 px-7 py-6">
          <BrandMark className="size-11 shrink-0 select-none" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-(--ui-red)/30 bg-(--ui-red)/10 px-2 py-0.5 text-[11px] font-medium text-(--ui-red)">
                <span className="size-1.5 rounded-full bg-(--ui-red) animate-pulse" />
                Service Offline
              </span>
            </div>
            <DialogPrimitive.Title asChild>
              <h2 className="mt-1 text-base font-semibold tracking-tight text-(--ui-text-primary)">
                {remoteReauth ? copy.remoteTitle : cloudDown ? copy.cloudDownTitle : copy.title}
              </h2>
            </DialogPrimitive.Title>
            <p className="mt-1 text-xs leading-relaxed text-(--ui-text-secondary)">
              {remoteReauth ? copy.remoteDescription : cloudDown ? copy.cloudDownDescription : copy.description}
            </p>
          </div>
        </div>

        <div className="grid gap-4 px-7 pb-7">
          <div className="rounded-xl border border-white/[0.08] bg-black/40 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-(--ui-red)">
              <AnimatedIcon name="AlertCircle" animated className="size-3.5 text-(--ui-red) shrink-0" />
              <span>{failureCopy.headline}</span>
            </div>
            {failureCopy.rawDetail ? (
              <div className="mt-2.5">
                <pre
                  className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.06] bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-(--ui-red) select-all"
                  data-selectable-text="true"
                >
                  {failureCopy.rawDetail}
                </pre>
              </div>
            ) : null}
          </div>

          <div className="grid gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {actions.map(action => {
                const isPrimary = !action.variant || action.variant === 'default'
                return (
                  <button
                    key={action.key}
                    disabled={Boolean(busy)}
                    onClick={action.onClick}
                    type="button"
                    className={cn(
                      'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-150 active:scale-95 focus:outline-none focus:ring-1 disabled:pointer-events-none disabled:opacity-50',
                      isPrimary
                        ? 'bg-(--ui-text-primary) text-(--ui-bg-chrome) hover:opacity-90 focus:ring-(--ui-border-subtle) shadow-[0_2px_10px_rgba(255,255,255,0.08)]'
                        : action.variant === 'ghost'
                          ? 'text-(--ui-text-secondary) hover:text-(--ui-text-primary) hover:opacity-90/[0.05] focus:ring-(--ui-border-subtle)'
                          : 'border border-white/[0.08] bg-white/[0.04] text-(--ui-text-secondary) hover:border-white/18 hover:opacity-90/[0.08] hover:text-white focus:ring-(--ui-border-subtle)'
                    )}
                  >
                    {action.busy && busy === action.busy ? (
                      <AnimatedIcon name="Loader2" animated className="size-3.5" />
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
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2 text-xs font-medium text-(--ui-text-secondary) hover:border-white/18 hover:opacity-90/[0.06] hover:text-(--ui-text-primary) transition-all duration-150 active:scale-95 focus:outline-none focus:ring-1 focus:ring-(--ui-border-subtle)"
              >
                <FileText className="size-3.5" />
                <span>{copy.openLogs}</span>
              </button>
            </div>
            {hint ? <p className="text-[11px] text-(--ui-text-secondary) leading-relaxed mt-0.5">{hint}</p> : null}
          </div>

          {logs.length > 0 ? (
            <div className="grid gap-2 pt-2 border-t border-white/[0.06]">
              <button
                className="-ml-1 inline-flex items-center gap-1.5 text-xs font-medium text-(--ui-text-secondary) hover:text-(--ui-text-secondary) transition-colors"
                onClick={() => setShowLogs(v => !v)}
                type="button"
              >
                {showLogs ? <ChevronDown className="size-3.5 text-(--ui-text-secondary)" /> : <ChevronRight className="size-3.5 text-(--ui-text-secondary)" />}
                <span>{showLogs ? copy.hideRecentLogs : copy.showRecentLogs}</span>
                <span className="text-[10px] rounded px-1.5 py-0.5 bg-white/[0.06] text-(--ui-text-secondary) tabular-nums">
                  {logs.length}
                </span>
              </button>
              {showLogs ? (
                <LogView className="max-h-48 rounded-xl border border-white/[0.06] bg-black/60 font-mono text-[11px] text-zinc-300 p-2.5">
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
