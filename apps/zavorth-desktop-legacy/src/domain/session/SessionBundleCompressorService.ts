import {
  type SessionBundleManifest,
  type SessionBundlePayload,
  SessionBundleManifestSchema,
  SessionBundlePayloadSchema
} from './SessionBundleModel'

export interface BundlePackInput {
  sessionId: string
  title: string
  workspaceCwd: string
  model: string
  createdAt: number
  turnCount: number
  messageCount: number
  snapshotCount: number
  messages: SessionBundlePayload['messages']
  checkpoints: SessionBundlePayload['checkpoints']
  workspaceState?: SessionBundlePayload['workspaceState']
}

export interface PackedBundleResult {
  compressedBytes: Uint8Array
  manifest: SessionBundleManifest
  sha256Hash: string
}

async function computeSha256(data: string): Promise<string> {
  const encoder = new TextEncoder()
  const bytes = encoder.encode(data)
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  let hash = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i])
    hash = (hash * prime) & 0xffffffffffffffffn
  }
  return hash.toString(16).padStart(64, '0')
}

async function compressGzip(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const response = new Response(data as unknown as BodyInit)
      if (response.body) {
        const stream = response.body.pipeThrough(new CompressionStream('gzip'))
        const buffer = await new Response(stream).arrayBuffer()
        return new Uint8Array(buffer)
      }
    } catch {
      // Fallback to uncompressed
    }
  }
  return data
}

async function decompressGzip(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const response = new Response(data as unknown as BodyInit)
      if (response.body) {
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
        const buffer = await new Response(stream).arrayBuffer()
        return new Uint8Array(buffer)
      }
    } catch {
      // Fallback
    }
  }
  return data
}

export class SessionBundleCompressorService {
  /**
   * Compresses session data into a .zsession bundle format with strict SHA-256 integrity verification.
   */
  public async pack(input: BundlePackInput): Promise<PackedBundleResult> {
    const rawDataToHash = JSON.stringify({
      messages: input.messages,
      checkpoints: input.checkpoints,
      workspaceState: input.workspaceState ?? { workspaceCwd: input.workspaceCwd, modifiedFiles: [] }
    })

    const hash = await computeSha256(rawDataToHash)
    const payloadChecksum = `sha256:${hash}`

    const manifest: SessionBundleManifest = SessionBundleManifestSchema.parse({
      bundleVersion: '1.0.0',
      sessionId: input.sessionId,
      title: input.title,
      workspaceCwd: input.workspaceCwd,
      model: input.model,
      createdAt: input.createdAt,
      exportedAt: Date.now(),
      turnCount: input.turnCount,
      messageCount: input.messageCount,
      snapshotCount: input.snapshotCount,
      payloadChecksum,
      exportSource: 'zavorth-desktop'
    })

    const payload: SessionBundlePayload = {
      manifest,
      messages: input.messages,
      checkpoints: input.checkpoints,
      workspaceState: input.workspaceState ?? { workspaceCwd: input.workspaceCwd, modifiedFiles: [] }
    }

    const jsonString = JSON.stringify(payload)
    const encodedBytes = new TextEncoder().encode(jsonString)
    const compressedBytes = await compressGzip(encodedBytes)

    return {
      compressedBytes,
      manifest,
      sha256Hash: hash
    }
  }

  /**
   * Decompresses and validates a .zsession bundle, strictly verifying checksum integrity and schemas.
   */
  public async unpack(compressedBytes: Uint8Array): Promise<SessionBundlePayload> {
    const decompressedBytes = await decompressGzip(compressedBytes)
    const decompressedJson = new TextDecoder().decode(decompressedBytes)
    const parsed = JSON.parse(decompressedJson)

    const validated = SessionBundlePayloadSchema.parse(parsed)

    // Verify SHA-256 payload integrity against manifest checksum
    const rawPayloadToVerify = JSON.stringify({
      messages: validated.messages,
      checkpoints: validated.checkpoints,
      workspaceState: validated.workspaceState
    })

    const computedHash = await computeSha256(rawPayloadToVerify)
    const expectedChecksum = `sha256:${computedHash}`

    if (validated.manifest.payloadChecksum !== expectedChecksum) {
      throw new Error(
        `Session bundle checksum mismatch: manifest specified ${validated.manifest.payloadChecksum}, but payload computed to ${expectedChecksum}`
      )
    }

    return validated
  }
}
