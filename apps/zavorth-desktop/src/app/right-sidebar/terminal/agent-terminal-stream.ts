type TerminalChunkWriter = (chunk: string) => void

const registeredWriters = new Map<string, TerminalChunkWriter>()
const terminalBacklog = new Map<string, string>()
const initialCommandHeaders = new Map<string, string>()
const recordedSnapshots = new Map<string, string>()
const recognizedCommandProcessIds = new Set<string>()

const MAX_OUTPUT_BACKLOG_BYTES = 256_000

export function registerAgentTerminalWriter(procId: string, writeFn: TerminalChunkWriter): () => void {
  registeredWriters.set(procId, writeFn)

  const existingHistory = terminalBacklog.get(procId)
  if (existingHistory) {
    writeFn(existingHistory)
  }

  return () => {
    if (registeredWriters.get(procId) === writeFn) {
      registeredWriters.delete(procId)
    }
  }
}

export function writeAgentTerminalChunk(procId: string, chunk: string): void {
  if (!procId || !chunk) {
    return
  }

  const currentBuffer = (terminalBacklog.get(procId) ?? '') + chunk
  const boundedBuffer =
    currentBuffer.length > MAX_OUTPUT_BACKLOG_BYTES
      ? currentBuffer.slice(-MAX_OUTPUT_BACKLOG_BYTES)
      : currentBuffer

  terminalBacklog.set(procId, boundedBuffer)
  registeredWriters.get(procId)?.(chunk)
}

export function seedAgentTerminalCommand(procId: string, commandString: string): void {
  const sanitizedCommand = commandString.trim()

  if (!procId || !sanitizedCommand || recognizedCommandProcessIds.has(procId)) {
    return
  }

  recognizedCommandProcessIds.add(procId)
  const formattedPromptHeader = `$ ${sanitizedCommand}\r\n`
  initialCommandHeaders.set(procId, formattedPromptHeader)
  writeAgentTerminalChunk(procId, formattedPromptHeader)
}

export function syncAgentTerminalSnapshot(procId: string, snapshotOutput: string): void {
  if (!procId || !snapshotOutput) {
    return
  }

  const currentBacklog = terminalBacklog.get(procId) ?? ''
  const promptHeader = initialCommandHeaders.get(procId) ?? ''
  const backlogBody =
    promptHeader && currentBacklog.startsWith(promptHeader)
      ? currentBacklog.slice(promptHeader.length)
      : currentBacklog
  const previousSnapshot = recordedSnapshots.get(procId) ?? ''

  if (
    snapshotOutput === previousSnapshot ||
    snapshotOutput === backlogBody ||
    backlogBody.endsWith(snapshotOutput)
  ) {
    recordedSnapshots.set(procId, snapshotOutput)
    return
  }

  if (snapshotOutput.startsWith(previousSnapshot)) {
    writeAgentTerminalChunk(procId, snapshotOutput.slice(previousSnapshot.length))
    recordedSnapshots.set(procId, snapshotOutput)
    return
  }

  if (snapshotOutput.startsWith(backlogBody)) {
    writeAgentTerminalChunk(procId, snapshotOutput.slice(backlogBody.length))
    recordedSnapshots.set(procId, snapshotOutput)
    return
  }

  const combinedOutput = `${promptHeader}${snapshotOutput}`.slice(-MAX_OUTPUT_BACKLOG_BYTES)
  recordedSnapshots.set(procId, snapshotOutput)
  terminalBacklog.set(procId, combinedOutput)
  registeredWriters.get(procId)?.(`\x1bc${combinedOutput}`)
}
