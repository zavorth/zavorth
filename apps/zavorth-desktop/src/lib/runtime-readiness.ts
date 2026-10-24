export interface SetupStatusSnapshot {
  provider_configured?: boolean
  ready?: boolean
  free_tier?: boolean
  other_providers?: boolean
  inference_provider?: string
  error?: string
  error_code?: string
  retryable?: boolean
  retry_after?: number
}

export interface RuntimeCheckSnapshot {
  error?: string
  free_tier?: boolean
  model?: string
  ok?: boolean
  provider?: string
}

export interface RuntimeReadinessSignals {
  setup: SetupStatusSnapshot | null
  setupError: string | null
  runtime: RuntimeCheckSnapshot | null
  runtimeError: string | null
}

export interface RuntimeReadinessOptions {
  defaultReason?: string
  requestedProvider?: string
  unknownReady?: boolean
}

export interface RuntimeReadinessResult {
  checksDisagree: boolean
  freeTier?: boolean
  model?: string
  ready: boolean
  reason: string | null
  source: 'fallback' | 'runtime_check' | 'setup_status'
}

export type RuntimeReadinessDisplay = 'checking' | 'needs_setup' | 'ready' | 'unavailable'

export type RuntimeReadinessRequester = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

const DEFAULT_CREDENTIALS_REASON = 'Add a provider credential before sending your first message.'

function extractErrorMessage(err: unknown): string | null {
  if (err instanceof Error) {
    return err.message
  }
  if (typeof err === 'string') {
    return err
  }
  if (err === null || err === undefined) {
    return null
  }
  return String(err)
}

function sanitizeStringMessage(text: string | null | undefined): string | null {
  const clean = text?.trim()
  return clean ? clean : null
}

async function safeRpcCall<T>(
  requester: RuntimeReadinessRequester,
  method: string,
  params?: Record<string, unknown>
): Promise<{ error: string | null; value: T | null }> {
  try {
    const res = await requester<T>(method, params)
    return { error: null, value: res }
  } catch (err) {
    return { error: extractErrorMessage(err), value: null }
  }
}

export async function fetchRuntimeReadinessSignals(
  requestGateway: RuntimeReadinessRequester,
  requestedProvider?: string
): Promise<RuntimeReadinessSignals> {
  const params = requestedProvider?.trim() ? { provider: requestedProvider.trim() } : undefined

  const [setupResult, runtimeResult] = await Promise.all([
    safeRpcCall<SetupStatusSnapshot>(requestGateway, 'setup.status'),
    safeRpcCall<RuntimeCheckSnapshot>(requestGateway, 'setup.runtime_check', params)
  ])

  return {
    runtime: runtimeResult.value,
    runtimeError: runtimeResult.error,
    setup: setupResult.value,
    setupError: setupResult.error
  }
}

export function interpretRuntimeReadiness(
  signals: RuntimeReadinessSignals,
  options: RuntimeReadinessOptions = {}
): RuntimeReadinessResult {
  const defaultReason = options.defaultReason ?? DEFAULT_CREDENTIALS_REASON
  const unknownReady = options.unknownReady ?? false

  const hasConfiguredSetup =
    typeof signals.setup?.provider_configured === 'boolean'
      ? Boolean(signals.setup.provider_configured)
      : undefined

  const isRuntimeExecutionOk =
    typeof signals.runtime?.ok === 'boolean' ? Boolean(signals.runtime.ok) : undefined

  const runtimeErrorMsg =
    sanitizeStringMessage(signals.runtime?.error) ?? sanitizeStringMessage(signals.runtimeError)
  const setupErrorMsg = sanitizeStringMessage(signals.setupError)

  const activeRouteDetails = {
    freeTier: typeof signals.runtime?.free_tier === 'boolean' ? signals.runtime.free_tier : undefined,
    model: sanitizeStringMessage(signals.runtime?.model) ?? undefined
  }

  const checksConflict =
    typeof hasConfiguredSetup === 'boolean' &&
    typeof isRuntimeExecutionOk === 'boolean' &&
    hasConfiguredSetup !== isRuntimeExecutionOk

  if (typeof isRuntimeExecutionOk === 'boolean') {
    if (isRuntimeExecutionOk) {
      return {
        ...activeRouteDetails,
        checksDisagree: checksConflict,
        ready: true,
        reason: null,
        source: 'runtime_check'
      }
    }

    let finalReason = runtimeErrorMsg ?? defaultReason

    if (checksConflict && hasConfiguredSetup) {
      finalReason = `${finalReason} setup.status reports configured credentials, but runtime resolution still failed.`
    }

    return {
      ...activeRouteDetails,
      checksDisagree: checksConflict,
      ready: false,
      reason: finalReason,
      source: 'runtime_check'
    }
  }

  if (typeof hasConfiguredSetup === 'boolean') {
    return {
      ...activeRouteDetails,
      checksDisagree: false,
      ready: hasConfiguredSetup,
      reason: hasConfiguredSetup ? null : (runtimeErrorMsg ?? setupErrorMsg ?? defaultReason),
      source: 'setup_status'
    }
  }

  return {
    ...activeRouteDetails,
    checksDisagree: false,
    ready: unknownReady,
    reason: unknownReady ? null : (runtimeErrorMsg ?? setupErrorMsg ?? defaultReason),
    source: 'fallback'
  }
}

export function runtimeReadinessDisplay(status: RuntimeReadinessResult | null): RuntimeReadinessDisplay {
  if (status === null) {
    return 'checking'
  }

  if (status.ready) {
    return 'ready'
  }

  return status.checksDisagree ? 'unavailable' : 'needs_setup'
}

export async function evaluateRuntimeReadiness(
  requestGateway: RuntimeReadinessRequester,
  options: RuntimeReadinessOptions = {}
): Promise<RuntimeReadinessResult> {
  const fetchedSignals = await fetchRuntimeReadinessSignals(requestGateway, options.requestedProvider)
  return interpretRuntimeReadiness(fetchedSignals, options)
}
