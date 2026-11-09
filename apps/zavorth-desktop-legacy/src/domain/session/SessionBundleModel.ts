import { z } from 'zod'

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
  exportSource: z.literal('zavorth-desktop')
})

export type SessionBundleManifest = z.infer<typeof SessionBundleManifestSchema>

export const SessionBundleMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  createdAt: z.number().int().positive(),
  turnIndex: z.number().int().nonnegative().optional(),
  toolCalls: z.array(z.record(z.string(), z.unknown())).optional()
})

export type SessionBundleMessage = z.infer<typeof SessionBundleMessageSchema>

export const SessionBundleCheckpointSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnIndex: z.number().int().nonnegative(),
  turnId: z.string().min(1),
  createdAt: z.number().int().positive(),
  summary: z.string(),
  messageIds: z.array(z.string()),
  filesModified: z.array(z.string()).optional()
})

export type SessionBundleCheckpoint = z.infer<typeof SessionBundleCheckpointSchema>

export const SessionBundlePayloadSchema = z.object({
  manifest: SessionBundleManifestSchema,
  messages: z.array(SessionBundleMessageSchema),
  checkpoints: z.array(SessionBundleCheckpointSchema),
  workspaceState: z.object({
    workspaceCwd: z.string(),
    modifiedFiles: z.array(z.string()).default([])
  }).optional()
})

export type SessionBundlePayload = z.infer<typeof SessionBundlePayloadSchema>

export const OfflineQueueJobStatusSchema = z.enum([
  'queued',
  'syncing',
  'delivered',
  'failed'
])

export type OfflineQueueJobStatus = z.infer<typeof OfflineQueueJobStatusSchema>

export const OfflineQueueJobSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnIndex: z.number().int().nonnegative(),
  prompt: z.string().min(1),
  status: OfflineQueueJobStatusSchema,
  retryCount: z.number().int().nonnegative().default(0),
  maxRetries: z.number().int().positive().default(5),
  createdAt: z.number().int().positive(),
  updatedAt: z.number().int().positive(),
  lastAttemptAt: z.number().int().positive().optional(),
  lastError: z.string().optional()
})

export type OfflineQueueJob = z.infer<typeof OfflineQueueJobSchema>
