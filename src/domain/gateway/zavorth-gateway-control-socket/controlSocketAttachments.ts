/**
 * Attachment fingerprinting and upload resolution shared by chat.send,
 * room.send, and conversation.send. One implementation keeps the idempotency
 * fingerprint and the resolved delivery payload identical across surfaces.
 */
import type { GatewayOpsControlHandler } from './controlSocketOpsManage.js';

export function attachmentFingerprint(rawAttachments: unknown): unknown[] {
  if (!Array.isArray(rawAttachments)) return [];
  return rawAttachments.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    const receipt =
      item.uploadReceipt && typeof item.uploadReceipt === 'object' && !Array.isArray(item.uploadReceipt)
        ? (item.uploadReceipt as Record<string, unknown>)
        : null;
    return [
      String(item.name ?? ''),
      String(item.uploadId ?? receipt?.uploadId ?? ''),
      String(receipt?.sha256 ?? ''),
    ];
  });
}

export function enrichDispatchParamsWithUploads(
  params: Record<string, unknown>,
  opsHandler: GatewayOpsControlHandler,
): Record<string, unknown> {
  if (!Array.isArray(params.attachments) || params.attachments.length === 0) {
    return params;
  }
  const resolvedAttachments = opsHandler.resolveChatAttachments(params.attachments);
  return {
    ...params,
    attachments: resolvedAttachments,
  };
}
