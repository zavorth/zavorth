import { z } from 'zod';
import { rendererLogger } from '../logging/rendererLogger.js';

export const SessionBundleManifestSchema = z.object({
  bundleVersion: z.literal('1.0.0'),
  sessionId: z.string().min(1),
  title: z.string(),
  workspaceCwd: z.string(),
  model: z.string(),
  createdAt: z.number().int().positive(),
  exportedAt: z.number().int().positive(),
  turnCount: z.number().int().nonnegative(),
  messageCount: z.number().int().nonnegative(),
  snapshotCount: z.number().int().nonnegative(),
  payloadChecksum: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  exportSource: z.literal('zavorth-desktop'),
});

export type SessionBundleManifest = z.infer<typeof SessionBundleManifestSchema>;

export const SessionBundleMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  createdAt: z.number().int().positive(),
  turnIndex: z.number().int().nonnegative().optional(),
  toolCalls: z.array(z.record(z.string(), z.unknown())).optional(),
});

export type SessionBundleMessage = z.infer<typeof SessionBundleMessageSchema>;

export const SessionBundleCheckpointSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnIndex: z.number().int().nonnegative(),
  turnId: z.string().min(1),
  createdAt: z.number().int().positive(),
  summary: z.string(),
  messageIds: z.array(z.string()),
  filesModified: z.array(z.string()).optional(),
});

export type SessionBundleCheckpoint = z.infer<typeof SessionBundleCheckpointSchema>;

export const SessionBundlePayloadSchema = z.object({
  manifest: SessionBundleManifestSchema,
  messages: z.array(SessionBundleMessageSchema),
  checkpoints: z.array(SessionBundleCheckpointSchema),
  workspaceState: z
    .object({
      workspaceCwd: z.string(),
      modifiedFiles: z.array(z.string()).default([]),
    })
    .optional(),
});

export type SessionBundlePayload = z.infer<typeof SessionBundlePayloadSchema>;

export interface BundlePackInput {
  readonly sessionId: string;
  readonly title: string;
  readonly workspaceCwd: string;
  readonly model: string;
  readonly createdAt: number;
  readonly turnCount: number;
  readonly messageCount: number;
  readonly snapshotCount: number;
  readonly messages: readonly SessionBundleMessage[];
  readonly checkpoints: readonly SessionBundleCheckpoint[];
  readonly workspaceState?: {
    readonly workspaceCwd: string;
    readonly modifiedFiles: readonly string[];
  };
}

export interface PackedBundleResult {
  readonly compressedBytes: Uint8Array;
  readonly manifest: SessionBundleManifest;
  readonly sha256Hash: string;
}

/** Computes SHA-256 hex digest with standard WebCrypto, falling back to 64-bit FNV-1a. */
export async function computeSha256(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(data);

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // FNV-1a 64-bit fallback padded to 64 hex characters
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i] ?? 0);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(64, '0');
}

/** Compresses raw bytes using native browser CompressionStream('gzip') with uncompressed fallback. */
export async function compressGzip(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const response = new Response(data as unknown as BodyInit);
      if (response.body) {
        const stream = response.body.pipeThrough(new CompressionStream('gzip'));
        const buffer = await new Response(stream).arrayBuffer();
        return new Uint8Array(buffer);
      }
    } catch (error) { rendererLogger.debug('Fallback to uncompressed byte stream', error); }
  }
  return data;
}

/** Decompresses gzip bytes using native browser DecompressionStream('gzip') with uncompressed fallback. */
export async function decompressGzip(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const response = new Response(data as unknown as BodyInit);
      if (response.body) {
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
        const buffer = await new Response(stream).arrayBuffer();
        return new Uint8Array(buffer);
      }
    } catch (error) { rendererLogger.debug('Fallback', error); }
  }
  return data;
}

/**
 * Packs session messages, checkpoints, and workspace state into a compressed .zsession bundle.
 */
export async function packSessionBundle(input: BundlePackInput): Promise<PackedBundleResult> {
  const rawDataToHash = JSON.stringify({
    messages: input.messages,
    checkpoints: input.checkpoints,
    workspaceState: input.workspaceState ?? { workspaceCwd: input.workspaceCwd, modifiedFiles: [] },
  });

  const hash = await computeSha256(rawDataToHash);
  const payloadChecksum = `sha256:${hash}`;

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
    exportSource: 'zavorth-desktop',
  });

  const payload: SessionBundlePayload = {
    manifest,
    messages: [...input.messages],
    checkpoints: [...input.checkpoints],
    workspaceState: input.workspaceState
      ? {
          workspaceCwd: input.workspaceState.workspaceCwd,
          modifiedFiles: [...input.workspaceState.modifiedFiles],
        }
      : { workspaceCwd: input.workspaceCwd, modifiedFiles: [] },
  };

  const jsonString = JSON.stringify(payload);
  const encodedBytes = new TextEncoder().encode(jsonString);
  const compressedBytes = await compressGzip(encodedBytes);

  return {
    compressedBytes,
    manifest,
    sha256Hash: hash,
  };
}

/**
 * Decompresses and validates a .zsession bundle, strictly verifying checksum integrity and schemas.
 */
export async function unpackSessionBundle(compressedBytes: Uint8Array): Promise<SessionBundlePayload> {
  const decompressedBytes = await decompressGzip(compressedBytes);
  const decompressedJson = new TextDecoder().decode(decompressedBytes);
  const parsed: unknown = JSON.parse(decompressedJson);

  const validated = SessionBundlePayloadSchema.parse(parsed);

  const rawPayloadToVerify = JSON.stringify({
    messages: validated.messages,
    checkpoints: validated.checkpoints,
    workspaceState: validated.workspaceState,
  });

  const computedHash = await computeSha256(rawPayloadToVerify);
  const expectedChecksum = `sha256:${computedHash}`;

  if (validated.manifest.payloadChecksum !== expectedChecksum) {
    throw new Error(
      `Session bundle checksum mismatch: manifest specified ${validated.manifest.payloadChecksum}, but payload computed to ${expectedChecksum}`,
    );
  }

  return validated;
}

/**
 * Service class wrapper for backward-compatibility with legacy session compressor calls.
 */
export class SessionBundleCompressorService {
  public async pack(input: BundlePackInput): Promise<PackedBundleResult> {
    return packSessionBundle(input);
  }

  public async unpack(compressedBytes: Uint8Array): Promise<SessionBundlePayload> {
    return unpackSessionBundle(compressedBytes);
  }
}

/**
 * Triggers a client-side download of a .zsession bundle file in web/Electron environments.
 */
export function downloadSessionBundleFile(bundle: {
  readonly compressedBytes: Uint8Array;
  readonly manifest: { readonly sessionId: string; readonly title?: string };
}): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    return;
  }

  const arrayBuffer = bundle.compressedBytes.buffer.slice(
    bundle.compressedBytes.byteOffset,
    bundle.compressedBytes.byteOffset + bundle.compressedBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/x-zsession' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const cleanId = (bundle.manifest.sessionId || 'session').replace(/[^a-zA-Z0-9_-]/g, '_');
  anchor.download = `${cleanId}.zsession`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
