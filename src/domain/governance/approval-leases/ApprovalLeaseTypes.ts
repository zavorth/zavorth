import { z } from 'zod';
import { resolveSemanticEndpoint } from '../policy/SemanticClassifierModel.js';

export type ApprovalLeaseRiskClass = "safe" | "low" | "medium" | "high" | "critical" | "unknown";

/**
 * Boundary validation for the optional endpoint scope of an approval
 * lease (security audit fix). The endpoint is a typed destination the
 * operator explicitly approved (for example the external URL of a
 * semantic-classifier ask); it is sourced exclusively from the
 * structured PolicyContext `target` field, never parsed from user text.
 *
 * The value is canonicalized with the SAME endpoint identity function
 * the semantic ask side uses (standard URL parser, never a regex), so
 * `lease.endpoint === ask.endpoint` is an exact-string, fail-closed
 * comparison over one shared normalization: the same destination
 * written differently on the grant side cannot silently fail, and a
 * different destination can never compare equal. Non-URL values pass
 * through untouched — they simply never match a canonical ask-side
 * endpoint.
 */
export const approvalLeaseEndpointSchema = z.string().trim().min(1).max(1024)
  .transform((value): string => resolveSemanticEndpoint(value) ?? value);

/**
 * Parses an optional lease endpoint at a trust boundary. Returns the
 * normalized endpoint string, or null when the value is absent or does
 * not conform. Callers that treat null as "absent" must document the
 * fail-closed consequence: a lease without a validated endpoint can
 * never satisfy an endpoint-scoped semantic ask.
 */
export function parseApprovalLeaseEndpoint(value: unknown): string | null {
  const result = approvalLeaseEndpointSchema.safeParse(value);
  return result.success ? result.data : null;
}

export type ApprovalLease = {
  leaseId: string;
  subjectId: string;
  workspaceId: string;
  channelId?: string;
  toolQualifiedName: string;
  toolFingerprint: string;
  riskClassAtGrant: ApprovalLeaseRiskClass;
  allowedOperations: string[];
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  grantReason: string;
  grantSource: "user_confirmed" | "admin_confirmed" | "test_only";
  auditCorrelationId: string;
  /**
   * Optional endpoint the operator explicitly approved for this lease
   * (security audit fix). Absent endpoint keeps today's tool+workspace
   * scope: such a lease satisfies endpoint-less semantic asks only —
   * it fails closed against any endpoint-scoped semantic ask, because
   * the operator approved something vaguer than what is being asked.
   */
  endpoint?: string;
};
