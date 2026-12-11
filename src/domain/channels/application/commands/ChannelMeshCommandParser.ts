export type ChannelMeshApprovalCommand = {
  action: 'approve' | 'deny';
  ref: string;
  choice: 'once' | 'session' | 'always';
};

export type ChannelMeshApprovalToken = { kind: 'ordinal'; ordinal: number };

const EXPLICIT_COMMAND_PATTERN =
  /^\/(approve|accept|reject|deny)\s+([A-Za-z0-9][A-Za-z0-9:_-]*)\s*(once|session|always)?\s*$/i;

const ORDINAL_PATTERN = /^([1-9])$/;

/**
 * Parses structured approval interactions typed on channel-mesh surfaces.
 *
 * Two deterministic layers, both closed token sets resolved only while an
 * approval is actually pending upstream: explicit slash commands carrying a
 * reference (`/approve <ref> [scope]`, including the bulk reference handled
 * by the coordinator) and bare menu ordinals (1-9).
 *
 * There are intentionally NO bare keyword forms. The removed English word
 * list (`approve|accept|ok|yes|y|always|reject|deny|no|cancel`) was the main
 * source of false positives — every single-word chat message matched a decision
 * it was not. Free-form language never becomes a decision through word
 * matching; it flows to the governed semantic pipeline
 * (ApprovalCoordinator -> SemanticApprovalClassifier -> RiskGovernor), which
 * clamps every free-text grant to a single-use 'once' and refuses inference
 * outright for HIGH/CRITICAL risk.
 */
export function parseChannelMeshApprovalCommand(text: string): ChannelMeshApprovalCommand | null {
  const match = EXPLICIT_COMMAND_PATTERN.exec(String(text || '').trim());
  if (!match) {
    return null;
  }
  const verb = match[1].toLowerCase();
  const action = verb === 'approve' || verb === 'accept' ? 'approve' : 'deny';
  const choice = (match[3]?.toLowerCase() as ChannelMeshApprovalCommand['choice']) || (action === 'deny' ? 'always' : 'once');
  if (!['once', 'session', 'always'].includes(choice)) {
    return null;
  }
  return { action, ref: match[2], choice };
}

export function parseChannelMeshApprovalToken(text: string): ChannelMeshApprovalToken | null {
  const trimmed = String(text || '').trim();
  const ordinal = ORDINAL_PATTERN.exec(trimmed);
  if (ordinal) {
    return { kind: 'ordinal', ordinal: Number(ordinal[1]) };
  }
  return null;
}
