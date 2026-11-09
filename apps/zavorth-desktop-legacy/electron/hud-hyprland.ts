import { hyprlandRequest, hyprlandSocketPath } from './hyprland'

export type HyprlandDispatchReply = 'ok' | 'wrong-syntax' | 'failed'

export interface HudHyprlandClient {
  readonly address: string
  readonly floating: boolean
  readonly pinned: boolean
}

type HyprlandGrammarFlavor = 'legacy' | 'lua'

export type HyprlandRequestFn = (socketPath: string, command: string) => Promise<string | null>

const MAX_PROMOTION_ATTEMPTS = 24
const RETRY_INTERVAL_MS = 100

let activeGrammarCache: HyprlandGrammarFlavor | null = null

export function resetHyprlandDispatchSyntax(): void {
  activeGrammarCache = null
}

export function classifyHyprlandDispatchReply(reply: string): HyprlandDispatchReply {
  const normalizedText = reply.trim()

  if (normalizedText === 'ok') {
    return 'ok'
  }

  if (normalizedText.startsWith('Invalid dispatcher') || normalizedText.startsWith('error:')) {
    return 'wrong-syntax'
  }

  return 'failed'
}

function normalizeWindowAddress(rawAddress: string): string {
  return rawAddress.startsWith('0x') || rawAddress.startsWith('0X') ? rawAddress : `0x${rawAddress}`
}

export function parseHudHyprlandClient(payload: string, targetTitle: string): HudHyprlandClient | null {
  let deserialized: unknown

  try {
    deserialized = JSON.parse(payload)
  } catch {
    return null
  }

  if (!Array.isArray(deserialized)) {
    return null
  }

  for (const clientItem of deserialized) {
    if (!clientItem || typeof clientItem !== 'object') {
      continue
    }

    const candidate = clientItem as {
      address?: unknown
      floating?: unknown
      pinned?: unknown
      title?: unknown
    }

    const isTargetTitle = candidate.title === targetTitle
    const hasValidAddress = typeof candidate.address === 'string' && candidate.address.length > 0

    if (!isTargetTitle || !hasValidAddress) {
      continue
    }

    return {
      address: normalizeWindowAddress(candidate.address as string),
      floating: candidate.floating === true,
      pinned: candidate.pinned === true
    }
  }

  return null
}

export function hudOverlayCommands(
  windowAddress: string,
  targetAction: 'float' | 'pin'
): { legacy: string; lua: string } {
  const windowSelector = `address:${windowAddress}`

  if (targetAction === 'float') {
    return {
      legacy: `dispatch setfloating ${windowSelector}`,
      lua: `dispatch hl.dsp.window.float({ action = "enable", window = "${windowSelector}" })`
    }
  }

  return {
    legacy: `dispatch pin ${windowSelector}`,
    lua: `dispatch hl.dsp.window.pin({ action = "enable", window = "${windowSelector}" })`
  }
}

async function executeDispatchWithFallback(
  requestSender: HyprlandRequestFn,
  socketFilePath: string,
  commandVariants: { legacy: string; lua: string }
): Promise<HyprlandDispatchReply> {
  const executionOrder: HyprlandGrammarFlavor[] =
    activeGrammarCache === 'lua' ? ['lua', 'legacy'] : ['legacy', 'lua']

  for (const grammar of executionOrder) {
    const activeCommand = grammar === 'legacy' ? commandVariants.legacy : commandVariants.lua
    const replyOutput = await requestSender(socketFilePath, activeCommand)

    if (replyOutput == null) {
      return 'failed'
    }

    const classification = classifyHyprlandDispatchReply(replyOutput)

    if (classification === 'wrong-syntax') {
      continue
    }

    activeGrammarCache = grammar
    return classification
  }

  return 'wrong-syntax'
}

export async function promoteHudOnHyprland(options: {
  title: string
  attempts?: number
  delayMs?: number
  env?: NodeJS.ProcessEnv
  request?: HyprlandRequestFn
  sleep?: (ms: number) => Promise<void>
  uid?: number
}): Promise<boolean> {
  const activeEnv = options.env ?? process.env
  const targetUid = options.uid ?? process.getuid?.() ?? 0
  const socketPath = hyprlandSocketPath(activeEnv, targetUid)

  if (!socketPath) {
    return false
  }

  const sendRequest = options.request ?? hyprlandRequest
  const delayExecution = options.sleep ?? (ms => new Promise(r => setTimeout(r, ms)))
  const totalAttempts = options.attempts ?? MAX_PROMOTION_ATTEMPTS
  const intervalMs = options.delayMs ?? RETRY_INTERVAL_MS

  for (let currentAttempt = 0; currentAttempt < totalAttempts; currentAttempt++) {
    if (currentAttempt > 0 && intervalMs > 0) {
      await delayExecution(intervalMs)
    }

    const clientsPayload = await sendRequest(socketPath, 'j/clients')
    if (!clientsPayload) {
      continue
    }

    const matchingClient = parseHudHyprlandClient(clientsPayload, options.title)
    if (!matchingClient) {
      continue
    }

    if (!matchingClient.floating) {
      const floatResult = await executeDispatchWithFallback(
        sendRequest,
        socketPath,
        hudOverlayCommands(matchingClient.address, 'float')
      )
      if (floatResult !== 'ok') {
        continue
      }
    }

    if (!matchingClient.pinned) {
      const pinResult = await executeDispatchWithFallback(
        sendRequest,
        socketPath,
        hudOverlayCommands(matchingClient.address, 'pin')
      )
      if (pinResult !== 'ok') {
        continue
      }
    }

    return true
  }

  return false
}
