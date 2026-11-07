export const P2P_PROTOCOL_VERSION = '2026-11-07.p2p-v1' as const;

export type P2pPayloadKind =
  | 'pairing_offer'
  | 'pairing_accept'
  | 'task_dispatch'
  | 'task_result'
  | 'memory_sync_push'
  | 'memory_sync_ack'
  | 'heartbeat_ping'
  | 'heartbeat_pong';

export interface P2pEnvelope<TPayload = unknown> {
  readonly version: typeof P2P_PROTOCOL_VERSION;
  readonly messageId: string;
  readonly senderPeerId: string;
  readonly recipientPeerId: string;
  readonly kind: P2pPayloadKind;
  readonly timestamp: string;
  readonly nonce: string;
  readonly payload: TPayload;
  readonly signatureHex: string;
}

export interface P2pEncryptedEnvelope {
  readonly version: typeof P2P_PROTOCOL_VERSION;
  readonly messageId: string;
  readonly senderPeerId: string;
  readonly recipientPeerId: string;
  readonly timestamp: string;
  readonly nonce: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly ciphertextHex: string;
  readonly signatureHex: string;
}

export interface P2pTaskDispatchPayload {
  readonly taskId: string;
  readonly action: string;
  readonly capabilityId: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly timeoutMs?: number;
}

export interface P2pTaskResultPayload {
  readonly taskId: string;
  readonly success: boolean;
  readonly output?: unknown;
  readonly error?: string;
  readonly durationMs: number;
}

export interface P2pMemorySyncDeltaPayload {
  readonly syncId: string;
  readonly sinceTimestamp?: string;
  readonly records: ReadonlyArray<{
    readonly key: string;
    readonly value: unknown;
    readonly category: string;
    readonly updatedAt: string;
    readonly version: number;
    readonly contentHash: string;
  }>;
}

export interface P2pMemorySyncAckPayload {
  readonly syncId: string;
  readonly appliedCount: number;
  readonly skippedCount: number;
  readonly currentHeadHash: string;
}
