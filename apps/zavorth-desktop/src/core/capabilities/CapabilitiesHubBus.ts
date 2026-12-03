import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export type CapabilityKind = 'skill' | 'plugin' | 'mcp' | 'toolset' | 'channel';

export interface UnifiedCapabilityItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: CapabilityKind;
  readonly enabled: boolean;
  readonly status: string;
  readonly supportsQrPairing?: boolean;
}

export interface ChannelQrPairingState {
  readonly channelId: string;
  readonly channelName: string;
  readonly loading: boolean;
  readonly qrDataUrl: string | null;
  readonly qrText: string | null;
  readonly summary: string | null;
  readonly status: string | null;
  readonly error: string | null;
}

export interface CapabilitiesHubState {
  readonly items: readonly UnifiedCapabilityItem[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly pendingToggleIds: readonly string[];
}

export const $capabilitiesHub = atom<CapabilitiesHubState>({
  items: [],
  loading: false,
  error: null,
  pendingToggleIds: [],
});

export const $channelQrPairing = atom<ChannelQrPairingState | null>(null);

interface RawPluginsResponse {
  readonly plugins?: readonly {
    readonly id?: string;
    readonly name?: string;
    readonly description?: string;
    readonly installed?: boolean;
    readonly enabled?: boolean;
    readonly status?: string;
  }[];
}

interface RawSkillEntry {
  readonly id?: string;
  readonly name?: string;
  readonly displayName?: string;
  readonly description?: string;
  readonly enabled?: boolean;
  readonly sourceTrust?: string;
}

interface RawSkillsResponse {
  readonly entries?: readonly RawSkillEntry[];
  readonly skills?: readonly RawSkillEntry[];
  readonly items?: readonly RawSkillEntry[];
  readonly disabledSkills?: readonly string[];
}

interface RawMcpServersResponse {
  readonly servers?: readonly {
    readonly name?: string;
    readonly id?: string;
    readonly description?: string;
    readonly enabled?: boolean;
    readonly status?: string;
  }[];
}

interface RawToolsetsResponse {
  readonly toolsets?: readonly {
    readonly name?: string;
    readonly description?: string;
    readonly enabled?: boolean;
  }[];
}

interface RawChannelEntry {
  readonly id?: string;
  readonly name?: string;
  readonly label?: string;
  readonly description?: string;
  readonly summary?: string;
  readonly status?: string;
  readonly readiness?: string;
  readonly enabled?: boolean;
  readonly configured?: boolean;
  readonly connected?: boolean;
  readonly liveReady?: boolean;
  readonly features?: { readonly qrLogin?: boolean };
  readonly actions?: readonly { readonly id?: string; readonly kind?: string }[];
}

interface RawChannelsEnvelope {
  readonly ok?: boolean;
  readonly data?: {
    readonly entries?: readonly RawChannelEntry[];
    readonly channels?: readonly RawChannelEntry[];
  };
}

interface RawChannelActionEnvelope {
  readonly ok?: boolean;
  readonly error?: string;
  readonly data?: {
    readonly ok?: boolean;
    readonly status?: string;
    readonly summary?: string;
    readonly loginQr?: {
      readonly dataUrl?: string | null;
      readonly qrDataUrl?: string | null;
      readonly qrCode?: string | null;
      readonly raw?: string | null;
      readonly status?: string | null;
      readonly message?: string | null;
    } | null;
  };
}

export async function loadCapabilitiesHub(): Promise<void> {
  const prev = $capabilitiesHub.get();
  $capabilitiesHub.set({ ...prev, loading: true, error: null });

  const [pluginsRes, skillsRes, mcpRes, toolsetsRes, channelsRes] = await Promise.all([
    fetchGatewayHttpJson<RawPluginsResponse>('/api/marketplace/plugins'),
    fetchGatewayHttpJson<RawSkillsResponse>('/api/marketplace/skills'),
    fetchGatewayHttpJson<RawMcpServersResponse | readonly Record<string, unknown>[]>('/api/mcp/servers'),
    fetchGatewayHttpJson<RawToolsetsResponse | readonly Record<string, unknown>[]>('/api/tools/toolsets'),
    fetchGatewayHttpJson<RawChannelsEnvelope>('/api/channels/overview'),
  ]);

  const anySuccess =
    pluginsRes.ok || skillsRes.ok || mcpRes.ok || toolsetsRes.ok || channelsRes.ok;

  const collected: UnifiedCapabilityItem[] = [];

  if (pluginsRes.ok && Array.isArray(pluginsRes.data?.plugins)) {
    for (const p of pluginsRes.data.plugins) {
      const id = String(p.id ?? p.name ?? '').trim();
      if (!id) continue;
      collected.push({
        id,
        name: String(p.name ?? id),
        description: String(p.description ?? ''),
        kind: 'plugin',
        enabled: Boolean(p.enabled ?? p.installed),
        status: String(p.status ?? (p.installed ? 'active' : 'available')),
      });
    }
  }

  if (skillsRes.ok && skillsRes.data) {
    const disabledSet = new Set(skillsRes.data.disabledSkills ?? []);
    const rawList = skillsRes.data.entries ?? skillsRes.data.skills ?? skillsRes.data.items ?? [];
    for (const s of rawList) {
      const id = String(s.id ?? s.name ?? '').trim();
      if (!id) continue;
      const enabled =
        s.enabled !== undefined
          ? Boolean(s.enabled)
          : !disabledSet.has(id) && !disabledSet.has(String(s.name ?? ''));
      collected.push({
        id,
        name: String(s.displayName ?? s.name ?? id),
        description: String(s.description ?? ''),
        kind: 'skill',
        enabled,
        status: enabled ? String(s.sourceTrust ?? 'active') : 'disabled',
      });
    }
  }

  if (mcpRes.ok && mcpRes.data) {
    const rawMcp = Array.isArray(mcpRes.data)
      ? mcpRes.data
      : Array.isArray((mcpRes.data as RawMcpServersResponse).servers)
        ? (mcpRes.data as RawMcpServersResponse).servers!
        : [];
    for (const m of rawMcp) {
      const record = m as { name?: string; id?: string; description?: string; enabled?: boolean; status?: string };
      const id = String(record.name ?? record.id ?? '').trim();
      if (!id) continue;
      collected.push({
        id,
        name: String(record.name ?? id),
        description: String(record.description ?? ''),
        kind: 'mcp',
        enabled: record.enabled !== false,
        status: String(record.status ?? (record.enabled !== false ? 'active' : 'disabled')),
      });
    }
  }

  if (toolsetsRes.ok && toolsetsRes.data) {
    const rawToolsets = Array.isArray(toolsetsRes.data)
      ? toolsetsRes.data
      : Array.isArray((toolsetsRes.data as RawToolsetsResponse).toolsets)
        ? (toolsetsRes.data as RawToolsetsResponse).toolsets!
        : [];
    for (const ts of rawToolsets) {
      const record = ts as { name?: string; description?: string; enabled?: boolean };
      const id = String(record.name ?? '').trim();
      if (!id) continue;
      collected.push({
        id,
        name: id,
        description: String(record.description ?? ''),
        kind: 'toolset',
        enabled: record.enabled !== false,
        status: record.enabled !== false ? 'active' : 'disabled',
      });
    }
  }

  const rawChannels = channelsRes.ok
    ? (channelsRes.data?.data?.entries ?? channelsRes.data?.data?.channels ?? [])
    : [];
  if (Array.isArray(rawChannels)) {
    for (const ch of rawChannels) {
      const id = String(ch.id ?? '').trim();
      if (!id) continue;
      const supportsQr =
        Boolean(ch.features?.qrLogin) ||
        (Array.isArray(ch.actions) &&
          ch.actions.some(
            (a: { readonly id?: string; readonly kind?: string }) =>
              a.kind === 'login-qr' || a.id === 'login-qr' || String(a.id ?? '').endsWith(':login-qr'),
          ));
      collected.push({
        id,
        name: String(ch.label ?? ch.name ?? id),
        description: String(ch.summary ?? ch.description ?? ''),
        kind: 'channel',
        enabled: Boolean(ch.liveReady ?? ch.connected ?? ch.configured ?? ch.enabled),
        status: String(ch.readiness ?? ch.status ?? 'idle'),
        supportsQrPairing: supportsQr,
      });
    }
  }

  $capabilitiesHub.set({
    items: collected,
    loading: false,
    error: anySuccess
      ? null
      : (pluginsRes.error || skillsRes.error || mcpRes.error || channelsRes.error || 'Gateway unavailable'),
    pendingToggleIds: [],
  });
}

export async function toggleUnifiedCapability(item: UnifiedCapabilityItem): Promise<void> {
  const nextEnabled = !item.enabled;
  const state = $capabilitiesHub.get();
  if (state.pendingToggleIds.includes(item.id)) return;

  $capabilitiesHub.set({
    ...state,
    pendingToggleIds: [...state.pendingToggleIds, item.id],
    items: state.items.map((cur) =>
      cur.id === item.id && cur.kind === item.kind ? { ...cur, enabled: nextEnabled } : cur,
    ),
  });

  let resultOk = false;
  if (item.kind === 'plugin') {
    const res = await fetchGatewayHttpJson('/api/marketplace/plugins/toggle', {
      method: 'POST',
      body: JSON.stringify({ id: item.id, name: item.name, installed: nextEnabled, enable: nextEnabled }),
    });
    resultOk = res.ok;
  } else if (item.kind === 'skill') {
    const res = await fetchGatewayHttpJson('/api/marketplace/skills/toggle', {
      method: 'POST',
      body: JSON.stringify({ id: item.id, name: item.name, installed: nextEnabled, enable: nextEnabled }),
    });
    resultOk = res.ok;
  } else if (item.kind === 'mcp') {
    const res = await fetchGatewayHttpJson(`/api/mcp/servers/${encodeURIComponent(item.id)}/enabled`, {
      method: 'PUT',
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    resultOk = res.ok;
  } else if (item.kind === 'toolset') {
    const res = await fetchGatewayHttpJson(`/api/tools/toolsets/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    resultOk = res.ok;
  }

  const after = $capabilitiesHub.get();
  $capabilitiesHub.set({
    ...after,
    pendingToggleIds: after.pendingToggleIds.filter((id) => id !== item.id),
    items: resultOk
      ? after.items
      : after.items.map((cur) =>
          cur.id === item.id && cur.kind === item.kind ? { ...cur, enabled: item.enabled } : cur,
        ),
  });
}

export async function requestChannelQrPairing(channelId: string, channelName: string): Promise<void> {
  $channelQrPairing.set({
    channelId,
    channelName,
    loading: true,
    qrDataUrl: null,
    qrText: null,
    summary: null,
    status: null,
    error: null,
  });

  const res = await fetchGatewayHttpJson<RawChannelActionEnvelope>(
    `/api/channels/${encodeURIComponent(channelId)}/action`,
    {
      method: 'POST',
      body: JSON.stringify({ actionId: 'login-qr' }),
      timeoutMs: 8000,
    },
  );

  if (!res.ok || !res.data?.ok) {
    $channelQrPairing.set({
      channelId,
      channelName,
      loading: false,
      qrDataUrl: null,
      qrText: null,
      summary: null,
      status: null,
      error: res.data?.error || res.error || 'QR pairing unavailable',
    });
    return;
  }

  const payload = res.data.data;
  const qr = payload?.loginQr;
  const qrDataUrl = qr?.dataUrl ?? qr?.qrDataUrl ?? null;
  const qrText = qr?.qrCode ?? qr?.raw ?? null;

  $channelQrPairing.set({
    channelId,
    channelName,
    loading: false,
    qrDataUrl: typeof qrDataUrl === 'string' && qrDataUrl.startsWith('data:image/') ? qrDataUrl : null,
    qrText: typeof qrText === 'string' && qrText.trim() ? qrText : null,
    summary: payload?.summary ?? qr?.message ?? null,
    status: payload?.status ?? qr?.status ?? null,
    error: null,
  });
}

export function closeChannelQrPairing(): void {
  $channelQrPairing.set(null);
}
