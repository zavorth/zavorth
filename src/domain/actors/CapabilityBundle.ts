export type CapabilityGrantType = 'allow' | 'deny' | 'ask-owner';
export type CapabilityRiskLevel = 'safe' | 'low' | 'medium' | 'high' | 'critical';

export interface CapabilityGrant {
  readonly tool: string;
  readonly grant: CapabilityGrantType;
}

export interface CapabilityBundle {
  readonly bundleId: string;
  readonly label: string;
  readonly capabilities: readonly CapabilityGrant[];
  readonly spendCeilingPerDayUsd?: number;
  readonly requireApprovalAboveRisk?: CapabilityRiskLevel;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export const OWNER_CAPABILITY_BUNDLE_ID = 'bundle_owner_unrestricted';

export const OWNER_CAPABILITY_BUNDLE: CapabilityBundle = {
  bundleId: OWNER_CAPABILITY_BUNDLE_ID,
  label: 'Owner Unrestricted Bundle',
  capabilities: [
    {
      tool: '*',
      grant: 'allow',
    },
  ],
  requireApprovalAboveRisk: 'critical',
};

export const DEFAULT_PUBLIC_GUEST_BUNDLE_ID = 'bundle_guest_public_default';

export const DEFAULT_PUBLIC_GUEST_BUNDLE: CapabilityBundle = {
  bundleId: DEFAULT_PUBLIC_GUEST_BUNDLE_ID,
  label: 'Guest Public Default Bundle',
  capabilities: [
    { tool: 'message', grant: 'allow' },
    { tool: 'read_file', grant: 'allow' },
    { tool: 'list_directory', grant: 'allow' },
    { tool: 'get_datetime', grant: 'allow' },
    { tool: 'zavorth_action', grant: 'allow' },
    { tool: 'session_search', grant: 'allow' },
    { tool: 'clarify', grant: 'allow' },
  ],
  spendCeilingPerDayUsd: 1.0,
  requireApprovalAboveRisk: 'medium',
};
