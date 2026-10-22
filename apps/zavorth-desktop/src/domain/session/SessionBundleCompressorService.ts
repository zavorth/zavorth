import * as crypto from 'node:crypto'
import * as zlib from 'node:zlib'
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
  compressedBytes: Buffer
  manifest: SessionBundleManifest
  sha256Hash: string
}

export class SessionBundleCompressorService {
  /**
   * Compresses session data into a .zsession bundle format with strict SHA-256 integrity verification.
   */
  public pack(input: BundlePackInput): PackedBundleResult {
    const rawDataToHash = JSON.stringify({
      messages: input.messages,
      checkpoints: input.checkpoints,
      workspaceState: input.workspaceState ?? { workspaceCwd: input.workspaceCwd, modifiedFiles: [] }
    })

    const hash = crypto.createHash('sha256').update(rawDataToHash, 'utf8').digest('hex')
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
    const compressedBytes = zlib.gzipSync(Buffer.from(jsonString, 'utf8'), { level: 9 })

    return {
      compressedBytes,
      manifest,
      sha256Hash: hash
    }
  }

  /**
   * Decompresses and validates a .zsession bundle, strictly verifying checksum integrity and schemas.
   */
  public unpack(compressedBytes: Buffer | Uint8Array): SessionBundlePayload {
    const buffer = Buffer.isBuffer(compressedBytes) ? compressedBytes : Buffer.from(compressedBytes)
    const decompressedJson = zlib.gunzipSync(buffer).toString('utf8')
    const parsed = JSON.parse(decompressedJson)

    const validated = SessionBundlePayloadSchema.parse(parsed)

    // Verify SHA-256 payload integrity against manifest checksum
    const rawPayloadToVerify = JSON.stringify({
      messages: validated.messages,
      checkpoints: validated.checkpoints,
      workspaceState: validated.workspaceState
    })

    const computedHash = crypto.createHash('sha256').update(rawPayloadToVerify, 'utf8').digest('hex')
    const expectedChecksum = `sha256:${computedHash}`

    if (validated.manifest.payloadChecksum !== expectedChecksum) {
      throw new Error(
        `Session bundle checksum mismatch: manifest specified ${validated.manifest.payloadChecksum}, but payload computed to ${expectedChecksum}`
      )
    }

    return validated
  }
}
