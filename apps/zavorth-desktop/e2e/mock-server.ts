/**
 * The desktop e2e mock inference server — an OpenAI-compatible
 * chat-completions SSE endpoint the generated sandbox config points at, so
 * the full chain (electron → the backend's serve entrypoint → provider →
 * inference → renderer) runs against a scripted model instead of a paid one.
 *
 * Responses are KEYWORD-ROUTED: each spec types a trigger phrase, the mock
 * matches it against the newest user text in the request and streams the
 * scripted turn back as standard OpenAI chunks. Anything unmatched gets the
 * canned MOCK_REPLY. Streams can be HELD open (a held stream keeps the turn
 * genuinely busy until the matching prompt arrives), and background turns can
 * be RELEASED on demand — the two levers every busy-state spec needs.
 *
 * The server is a module singleton: startMockServer starts (or returns) it,
 * restartMockServer resets the scripted state between tests without moving
 * the URL, and receivedUserTexts answers what user texts the model has seen.
 */

import * as http from 'node:http'

// ─── The scripted constants (the specs' contract) ───────────────────────

export const MOCK_REPLY =
  'Hello from the mock inference server! The full boot chain is working.'

export const BLOCKING_CLARIFY_TRIGGER = 'E2E_BLOCKING_CLARIFY_TRIGGER'
export const BLOCKING_CLARIFY_QUESTION =
  'Which database engine should the e2e scenario target: SQLite or Postgres?'

export const BATCH_CLARIFY_TRIGGER = 'E2E_BATCH_CLARIFY_TRIGGER'
export const BATCH_CLARIFY_QUESTIONS = [
  {
    question: 'Should the batch flow persist drafts?',
    options: [
      { label: 'Yes, persist drafts', value: 'persist' },
      { label: 'No, keep them in memory', value: 'memory' },
    ],
  },
  {
    question: 'Which channel receives the batch summary?',
    options: [
      { label: 'Coffee channel', value: 'coffee' },
      { label: 'Morning digest channel', value: 'morning' },
    ],
  },
  {
    question: 'How many retries before the batch gives up?',
    options: [
      { label: 'Three retries', value: '3' },
      { label: 'Five retries', value: '5' },
    ],
  },
]

export const CORRECTION_SWITCH_TRIGGER = 'E2E_CORRECTION_SWITCH_TRIGGER'

export const VERIFICATION_STOP_TRIGGER = 'E2E_VERIFICATION_STOP_TRIGGER'
export const VERIFICATION_STOP_TEXT =
  'Verification stopped: the requested follow-up will not run.'

export const TASK_PANEL_RESUME_TRIGGER = 'E2E_TASK_PANEL_RESUME_TRIGGER'

export const SIDEBAR_TEXTS = {
  interims: ['Sidebar interlude one is streaming.', 'Sidebar interlude two keeps the session busy.'],
  finalText: 'Sidebar final reply landed after the interludes.',
}

export const SIDEBAR_CROSS_TEXTS = {
  interims: ['Cross-profile interlude one is streaming.', 'Cross-profile interlude two holds the lane.'],
  finalText: 'Cross-profile final reply landed after the interludes.',
}

export const INTERIM_TEXTS = {
  interims: ['Interim thought one is streaming.', 'Interim thought two follows.'],
  finalText: 'Interim scenario final reply landed.',
}

/** The sentinel a background-turn spec types to park a genuinely busy turn. */
export const BACKGROUND_RELEASE_TRIGGER = 'E2E_BACKGROUND_RELEASE_TRIGGER'
const BACKGROUND_RELEASE_TEXT = 'Background turn released by the spec.'

/**
 * Typing this trigger makes the mock answer with a real tool_call for the
 * runtime's design export upload tool — the sandbox has no connectors file,
 * so the tool answers "not connected" carrying the connection card block,
 * and the chat renders the design connection card.
 */
export const DESIGN_EXPORT_TRIGGER = 'E2E_DESIGN_EXPORT_TO_SLIDES'

// ─── Types ──────────────────────────────────────────────────────────────

export interface MockServerOptions {
  /**
   * The FIRST stream the server answers holds open (the turn stays busy)
   * until a later request's user text contains this prompt; then it
   * completes with MOCK_REPLY. The busy-state specs' lever.
   */
  holdFirstStreamForPrompt?: string
  /**
   * Like holdFirstStreamForPrompt, but the hold ends when any request
   * message content contains the given text (used by the multi-lane
   * scenarios whose release arrives from another surface).
   */
  holdFirstCompletionContaining?: string
}

export interface MockServer {
  url: string
  port: number
  close(): Promise<void>
}

export interface BackgroundReleaseHandle {
  /** Completes every held background stream with its final text. */
  release(): void
}

interface TurnScript {
  interims?: readonly string[]
  finalText: string
}

interface HeldStream {
  respond(): void
}

interface ServerState {
  options: MockServerOptions
  /** The user texts of every request, oldest first. */
  receivedUserTexts: string[]
  /** True once the first completion has been answered (hold levers). */
  firstCompletionAnswered: boolean
  /** Background streams parked on the release handle, waiting. */
  backgroundStreams: HeldStream[]
  /** The pending hold releases: prompts that unblock a held first stream. */
  heldFirstStream: { forPrompt?: string; containing?: string; respond(): void } | null
}

let server: http.Server | null = null
let state: ServerState | null = null
let portPromise: Promise<number> | null = null

// ─── OpenAI chunk plumbing ──────────────────────────────────────────────

interface ChatMessage {
  role?: string
  content?: unknown
}

interface ChatRequestBody {
  messages?: ChatMessage[]
  stream?: boolean
}

function chunkPayload(delta: Record<string, unknown>, finishReason: string | null): string {
  return JSON.stringify({
    id: `chatcmpl-e2e-${Math.random().toString(36).slice(2)}`,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'mock-model',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })
}

function textChunk(text: string): string {
  return chunkPayload({ role: 'assistant', content: text }, null)
}

function endChunk(): string {
  return chunkPayload({}, 'stop')
}

function toolCallChunks(name: string, args: Record<string, unknown>): string[] {
  const argumentsJson = JSON.stringify(args)
  return [
    chunkPayload(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call-e2e-${Math.random().toString(36).slice(2)}`,
            type: 'function',
            function: { name, arguments: argumentsJson },
          },
        ],
      },
      'tool_calls',
    ),
  ]
}

function sseFrame(payload: string): string {
  return `data: ${payload}\n\n`
}

/** The newest user text in a request body, if any. */
function newestUserText(body: ChatRequestBody): string {
  const messages = Array.isArray(body.messages) ? body.messages : []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.role !== 'user') {
      continue
    }
    if (typeof message.content === 'string' && message.content.trim().length > 0) {
      return message.content
    }
    if (Array.isArray(message.content)) {
      const textPart = message.content.find(
        (part) => typeof part === 'object' && part !== null && typeof (part as { text?: unknown }).text === 'string',
      ) as { text?: string } | undefined
      if (textPart?.text) {
        return textPart.text
      }
    }
  }
  return ''
}

function everyMessageText(body: ChatRequestBody): string {
  const messages = Array.isArray(body.messages) ? body.messages : []
  return messages
    .map((message) => (typeof message.content === 'string' ? message.content : ''))
    .join('\n')
}

// ─── The scripted turns ─────────────────────────────────────────────────

function scriptForTrigger(trigger: string): TurnScript | null {
  if (trigger.includes(BLOCKING_CLARIFY_TRIGGER)) {
    // The question streams first; the stream then HOLDS until the spec
    // answers, keeping the turn genuinely busy (the Stop affordance).
    return { finalText: BLOCKING_CLARIFY_QUESTION }
  }
  if (trigger.includes(BATCH_CLARIFY_TRIGGER)) {
    return { interims: BATCH_CLARIFY_QUESTIONS.map((entry) => entry.question), finalText: MOCK_REPLY }
  }
  if (trigger.includes(VERIFICATION_STOP_TRIGGER)) {
    return { finalText: VERIFICATION_STOP_TEXT }
  }
  if (trigger.includes('E2E_SIDEBAR_TRIGGER')) {
    return { interims: SIDEBAR_TEXTS.interims, finalText: SIDEBAR_TEXTS.finalText }
  }
  if (trigger.includes('E2E_SIDEBAR_CROSS_TRIGGER')) {
    return { interims: SIDEBAR_CROSS_TEXTS.interims, finalText: SIDEBAR_CROSS_TEXTS.finalText }
  }
  if (trigger.includes('E2E_INTERIM_TRIGGER')) {
    return { interims: INTERIM_TEXTS.interims, finalText: INTERIM_TEXTS.finalText }
  }
  if (trigger.includes(BACKGROUND_RELEASE_TRIGGER)) {
    return { finalText: BACKGROUND_RELEASE_TEXT }
  }
  if (trigger.includes(CORRECTION_SWITCH_TRIGGER) || trigger.includes('E2E_COMPRESSION_') || trigger.includes('E2E_TASK_PANEL')) {
    return { finalText: MOCK_REPLY }
  }
  return null
}

function streamScript(res: http.ServerResponse, script: TurnScript, afterChunks?: () => void): void {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })
  for (const interim of script.interims ?? []) {
    res.write(sseFrame(textChunk(interim)))
  }
  res.write(sseFrame(textChunk(script.finalText)))
  if (afterChunks) {
    afterChunks()
    return
  }
  res.write(sseFrame(endChunk()))
  res.write('data: [DONE]\n\n')
  res.end()
}

// ─── The singleton server ──────────────────────────────────────────────

function handleCompletions(req: http.IncomingMessage, res: http.ServerResponse): void {
  const chunks: Buffer[] = []
  req.on('data', (chunk: Buffer) => chunks.push(chunk))
  req.on('end', () => {
    if (!state) {
      res.writeHead(500)
      res.end('mock server not started')
      return
    }
    let body: ChatRequestBody = {}
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ChatRequestBody
    } catch {
      res.writeHead(400)
      res.end('invalid JSON body')
      return
    }

    const userText = newestUserText(body)
    if (userText) {
      state.receivedUserTexts.push(userText)
    }

    // The first-stream hold levers: park the very first stream until the
    // release prompt arrives in a LATER request, keeping the turn busy.
    const options = state.options
    if (!state.firstCompletionAnswered) {
      const forPrompt = options.holdFirstStreamForPrompt
      const containing = options.holdFirstCompletionContaining
      if (forPrompt || containing) {
        state.firstCompletionAnswered = true
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        })
        res.write(sseFrame(textChunk(MOCK_REPLY)))
        state.heldFirstStream = {
          forPrompt: forPrompt ?? undefined,
          containing: containing ?? undefined,
          respond: () => {
            res.write(sseFrame(endChunk()))
            res.write('data: [DONE]\n\n')
            res.end()
          },
        }
        return
      }
    }

    // A held first stream releases when its prompt arrives — a hold with no
    // matcher (the blocking clarify) releases on any next request.
    const held = state.heldFirstStream
    if (held) {
      const releasedByPrompt = held.forPrompt !== undefined && userText.includes(held.forPrompt)
      const releasedByContent = held.containing !== undefined && everyMessageText(body).includes(held.containing)
      const releasedByAnyRequest = held.forPrompt === undefined && held.containing === undefined
      if (releasedByPrompt || releasedByContent || (releasedByAnyRequest && userText.length > 0)) {
        state.heldFirstStream = null
        held.respond()
      }
    }

    // Background turns park on the release handle and never finish alone.
    if (userText.includes(BACKGROUND_RELEASE_TRIGGER)) {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      res.write(sseFrame(textChunk(BACKGROUND_RELEASE_TEXT)))
      state.backgroundStreams.push({
        respond: () => {
          res.write(sseFrame(endChunk()))
          res.write('data: [DONE]\n\n')
          res.end()
        },
      })
      return
    }

    state.firstCompletionAnswered = true
    if (userText.includes(DESIGN_EXPORT_TRIGGER)) {
      // The real tool round-trip: the mock calls the runtime's design export
      // upload tool; the sandbox has no connectors file, so the tool answers
      // "not connected" carrying the connection card block — the chat then
      // renders the design connection card.
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      for (const payload of toolCallChunks('design_export_upload', {
        service: 'google-slides',
        title: 'Launch Plan',
      })) {
        res.write(sseFrame(payload))
      }
      res.write('data: [DONE]\n\n')
      res.end()
      return
    }
    const script = scriptForTrigger(userText)
    if (userText.includes(BATCH_CLARIFY_TRIGGER)) {
      streamScript(res, { interims: BATCH_CLARIFY_QUESTIONS.map((entry) => entry.question), finalText: MOCK_REPLY })
      return
    }
    if (userText.includes(BLOCKING_CLARIFY_TRIGGER)) {
      // The blocking clarify: the question streams, then the stream HOLDS
      // until the spec's answer arrives — the turn stays busy the whole way.
      streamScript(res, { finalText: BLOCKING_CLARIFY_QUESTION }, () => {
        state!.heldFirstStream = {
          respond: () => {
            res.write(sseFrame(endChunk()))
            res.write('data: [DONE]\n\n')
            res.end()
          },
        }
      })
      return
    }
    streamScript(res, script ?? { finalText: MOCK_REPLY })
  })
}

function requestHandler(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = req.url ?? ''
  if (req.method === 'POST' && url.includes('/chat/completions')) {
    handleCompletions(req, res)
    return
  }
  // The provider layer usually probes the models list once at boot.
  if (req.method === 'GET' && url.includes('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        object: 'list',
        data: [{ id: 'mock-model', object: 'model', owned_by: 'mock' }],
      }),
    )
    return
  }
  res.writeHead(404)
  res.end('not found')
}

function resetState(options: MockServerOptions = {}): void {
  state = {
    options,
    receivedUserTexts: [],
    firstCompletionAnswered: false,
    backgroundStreams: [],
    heldFirstStream: null,
  }
}

async function listen(serverToStart: http.Server): Promise<number> {
  return new Promise((resolve) => {
    serverToStart.listen(0, '127.0.0.1', () => {
      const address = serverToStart.address()
      resolve(typeof address === 'object' && address !== null ? address.port : 0)
    })
  })
}

/** Starts (or returns) the singleton mock server with fresh scripted state. */
export async function startMockServer(options: MockServerOptions = {}): Promise<MockServer> {
  if (server) {
    resetState(options)
    const port = await portPromise
    return { url: `http://127.0.0.1:${port}`, port, close: closeServer }
  }
  server = http.createServer(requestHandler)
  portPromise = listen(server)
  const port = await portPromise
  resetState(options)
  return { url: `http://127.0.0.1:${port}`, port, close: closeServer }
}

/**
 * Resets the scripted state without moving the URL — the between-tests
 * lever for turn indices, recorded requests and held streams.
 */
export async function restartMockServer(options: MockServerOptions = {}): Promise<MockServer> {
  if (!server) {
    return startMockServer(options)
  }
  // Held streams from the previous test finish quietly.
  resetState(options)
  const port = await portPromise
  return { url: `http://127.0.0.1:${port}`, port, close: closeServer }
}

/** Every user text the mock has seen since the last (re)start, oldest first. */
export function receivedUserTexts(): string[] {
  return state ? [...state.receivedUserTexts] : []
}

/** A handle that completes every background turn parked on the sentinel. */
export function createBackgroundReleaseHandle(): BackgroundReleaseHandle {
  return {
    release(): void {
      if (!state) {
        return
      }
      const parked = [...state.backgroundStreams]
      state.backgroundStreams = []
      for (const stream of parked) {
        stream.respond()
      }
        },
  }
}

async function closeServer(): Promise<void> {
  const current = server
  server = null
  state = null
  portPromise = null
  if (!current) {
    return
  }
  await new Promise<void>((resolve) => {
    current.close(() => resolve(undefined))
  })
}
