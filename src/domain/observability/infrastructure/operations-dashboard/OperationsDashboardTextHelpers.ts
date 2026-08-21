import type { OperationsHealthSnapshot } from '../../../../observability/OperationsHealthService.js';

export type OperationsDashboardNow = () => Date;

type OperationsDashboardLocalChannelLike = {
  enabled: boolean;
  started: boolean;
  recipientsConfigured: number;
  lastError: string | null;
  mode?: string | null;
  providerConfigured?: boolean;
  webhookConfigured?: boolean;
  nativeConfigured?: boolean;
};

export function formatUptime(uptimeSeconds: number): string {
  const total = Math.max(0, Number(uptimeSeconds || 0));
  if (total >= 3600) {
    return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m`;
  }
  return `${Math.floor(total / 60)}m ${total % 60}s`;
}

export function formatAge(now: OperationsDashboardNow, isoTimestamp: string | null): string {
  if (!isoTimestamp) {
    return 'no publish recorded';
  }

  const timestamp = Date.parse(isoTimestamp);
  if (!Number.isFinite(timestamp)) {
    return 'publish with invalid date';
  }

  const diffMs = Math.max(0, now().getTime() - timestamp);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days} d ago`;
}

export function formatShortHash(hash: string | null): string {
  const normalized = String(hash || '').trim();
  if (!normalized) {
    return 'without hash';
  }

  return normalized.slice(0, 10);
}

export function getTenantSummary(operations: OperationsHealthSnapshot): OperationsHealthSnapshot['tenants'] {
  return operations.tenants || {
    totalCount: 0,
    sharedCount: 0,
    personalCount: 0,
    pendingOnboardingCount: 0,
    publicServerCount: 0,
    byPlatform: {},
    recent: [],
    pendingOnboarding: [],
    file: '',
  };
}

export function localChannelNeedsAttention(channel: OperationsDashboardLocalChannelLike | undefined): boolean {
  return Boolean(
    channel?.enabled &&
      (!channel.started ||
        channel.recipientsConfigured < 1 ||
        channel.lastError ||
        channel.providerConfigured === false ||
        (channel.mode === 'cloud-api' && channel.webhookConfigured === false) ||
        (channel.mode === 'native' && channel.nativeConfigured === false)),
  );
}

export function describeLocalChannelAttention(
  channel: OperationsDashboardLocalChannelLike | undefined,
  channelLabel: string,
  recipientsLabel: string,
  bootstrapLabel: string,
): string {
  if (channel?.lastError) {
    return `Latest error in ${channelLabel}: ${channel.lastError}`;
  }
  if (channel?.mode === 'cloud-api' && channel.providerConfigured === false) {
    return `${channelLabel} in Cloud API, but still missing minimal credentials for webhook and real outbound.`;
  }
  if (channel?.mode === 'cloud-api' && channel.webhookConfigured === false) {
    return `${channelLabel} in Cloud API, but verify token or webhook validation has not been confirmed yet.`;
  }
  if (channel?.mode === 'native' && channel.nativeConfigured === false) {
    return `${channelLabel} in native mode, but still missing valid credential to confirm real runtime.`;
  }
  if (!channel?.started) {
    return `${channelLabel} enabled, but ${bootstrapLabel} has not confirmed ready state yet.`;
  }
  if ((channel?.recipientsConfigured || 0) < 1) {
    return `${channelLabel} enabled, but still missing ${recipientsLabel} allowed for mesh rollout.`;
  }
  return `${channelLabel} still needs operational preparation.`;
}
