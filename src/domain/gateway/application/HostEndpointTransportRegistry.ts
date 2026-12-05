import os from 'node:os';

export type HostTransportAdapterKind =
  | 'local'
  | 'lan'
  | 'tailscale'
  | 'wireguard'
  | 'tunnel'
  | 'custom_url';

export type HostEndpointScope =
  | 'loopback'
  | 'private_network'
  | 'mesh_vpn'
  | 'public_internet';

export interface HostEndpointCandidate {
  readonly id: string;
  readonly adapter: HostTransportAdapterKind;
  readonly label: string;
  readonly endpoint: string | null;
  readonly available: boolean;
  readonly scope: HostEndpointScope;
  readonly description: string;
}

export interface HostEndpointDiscoveryContext {
  readonly port: number;
  readonly customEndpoint?: string | null;
  readonly interfaces?: NodeJS.Dict<os.NetworkInterfaceInfo[]>;
}

/**
 * Pluggable transport endpoint provider contract (SOLID / zero vendor lock-in).
 * Tailscale, LAN, WireGuard, Cloudflare Tunnel, or any custom reverse proxy
 * implements this same interface without coupling core Space/NodeMesh logic.
 */
export interface HostEndpointProvider {
  readonly kind: HostTransportAdapterKind;
  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[];
}

function isIpv4(info: os.NetworkInterfaceInfo): boolean {
  return info.family === 'IPv4' || (info.family as unknown) === 4;
}

function isTailscaleCgnatIp(address: string): boolean {
  const parts = address.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  return parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

function isPrivateLanIp(address: string): boolean {
  const parts = address.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  if (parts[0] === 10) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

export function validateCustomHostEndpoint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid hostEndpoint URL. Expected ws://, wss://, http://, or https://.');
  }
  if (!['ws:', 'wss:', 'http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported hostEndpoint protocol "${parsed.protocol}". Use ws://, wss://, http://, or https://.`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

export class LocalLoopbackEndpointProvider implements HostEndpointProvider {
  readonly kind: HostTransportAdapterKind = 'local';

  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    return [
      {
        id: 'local:loopback',
        adapter: 'local',
        label: 'Localhost (este dispositivo)',
        endpoint: `ws://127.0.0.1:${context.port}`,
        available: true,
        scope: 'loopback',
        description: 'Acessível apenas nesta máquina local.',
      },
    ];
  }
}

export class LanInterfaceEndpointProvider implements HostEndpointProvider {
  readonly kind: HostTransportAdapterKind = 'lan';

  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    const ifaces = context.interfaces ?? os.networkInterfaces();
    const candidates: HostEndpointCandidate[] = [];
    for (const [ifaceName, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      const lower = ifaceName.toLowerCase();
      if (lower.includes('tailscale') || lower.startsWith('wg') || lower.startsWith('zt')) {
        continue;
      }
      for (const entry of entries) {
        if (entry.internal || !isIpv4(entry)) continue;
        if (isTailscaleCgnatIp(entry.address)) continue;
        if (!isPrivateLanIp(entry.address)) continue;
        candidates.push({
          id: `lan:${ifaceName}:${entry.address}`,
          adapter: 'lan',
          label: `Rede local · ${ifaceName}`,
          endpoint: `ws://${entry.address}:${context.port}`,
          available: true,
          scope: 'private_network',
          description: 'Qualquer pessoa ou Zavorth no mesmo Wi-Fi / LAN.',
        });
      }
    }
    if (candidates.length === 0) {
      return [
        {
          id: 'lan:unavailable',
          adapter: 'lan',
          label: 'Rede local (LAN / Wi-Fi)',
          endpoint: null,
          available: false,
          scope: 'private_network',
          description: 'Nenhuma interface IPv4 privada detectada.',
        },
      ];
    }
    return candidates;
  }
}

export class TailscaleEndpointProvider implements HostEndpointProvider {
  readonly kind: HostTransportAdapterKind = 'tailscale';

  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    const ifaces = context.interfaces ?? os.networkInterfaces();
    const candidates: HostEndpointCandidate[] = [];
    for (const [ifaceName, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      const isTsName = ifaceName.toLowerCase().includes('tailscale');
      for (const entry of entries) {
        if (entry.internal || !isIpv4(entry)) continue;
        if (isTsName || isTailscaleCgnatIp(entry.address)) {
          candidates.push({
            id: `tailscale:${entry.address}`,
            adapter: 'tailscale',
            label: `Tailscale · ${entry.address}`,
            endpoint: `ws://${entry.address}:${context.port}`,
            available: true,
            scope: 'mesh_vpn',
            description: 'Malha privada criptografada (sem abrir portas no roteador).',
          });
        }
      }
    }
    if (candidates.length === 0) {
      return [
        {
          id: 'tailscale:unavailable',
          adapter: 'tailscale',
          label: 'Tailscale (opcional)',
          endpoint: null,
          available: false,
          scope: 'mesh_vpn',
          description: 'Adaptador opcional — não detectado ativo nesta máquina.',
        },
      ];
    }
    return candidates;
  }
}

export class OverlayVpnEndpointProvider implements HostEndpointProvider {
  readonly kind: HostTransportAdapterKind = 'wireguard';

  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    const ifaces = context.interfaces ?? os.networkInterfaces();
    const candidates: HostEndpointCandidate[] = [];
    for (const [ifaceName, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      const lower = ifaceName.toLowerCase();
      const isOverlay =
        lower.startsWith('wg') ||
        lower.startsWith('zt') ||
        lower.includes('wireguard') ||
        lower.includes('zerotier') ||
        lower.includes('nebula');
      if (!isOverlay) continue;
      for (const entry of entries) {
        if (entry.internal || !isIpv4(entry)) continue;
        candidates.push({
          id: `wireguard:${ifaceName}:${entry.address}`,
          adapter: 'wireguard',
          label: `VPN / Overlay · ${ifaceName}`,
          endpoint: `ws://${entry.address}:${context.port}`,
          available: true,
          scope: 'mesh_vpn',
          description: 'Interface VPN/Overlay detectada (WireGuard, ZeroTier ou Nebula).',
        });
      }
    }
    return candidates;
  }
}

export class CustomEndpointProvider implements HostEndpointProvider {
  readonly kind: HostTransportAdapterKind = 'custom_url';

  discover(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    const normalized = context.customEndpoint ? context.customEndpoint.trim() : '';
    return [
      {
        id: 'custom_url:configured',
        adapter: 'custom_url',
        label: 'Túnel / URL Pública (agnóstico)',
        endpoint: normalized || null,
        available: Boolean(normalized),
        scope: 'public_internet',
        description: 'Cloudflare Tunnel, reverse proxy (Caddy/Nginx), ngrok, FRP ou domínio próprio (wss://).',
      },
    ];
  }
}

export class HostEndpointTransportRegistry {
  readonly #providers: HostEndpointProvider[];

  constructor(providers?: readonly HostEndpointProvider[]) {
    this.#providers = providers
      ? [...providers]
      : [
          new LocalLoopbackEndpointProvider(),
          new LanInterfaceEndpointProvider(),
          new TailscaleEndpointProvider(),
          new OverlayVpnEndpointProvider(),
          new CustomEndpointProvider(),
        ];
  }

  registerProvider(provider: HostEndpointProvider): void {
    this.#providers.push(provider);
  }

  listEndpoints(context: HostEndpointDiscoveryContext): readonly HostEndpointCandidate[] {
    const results: HostEndpointCandidate[] = [];
    for (const provider of this.#providers) {
      results.push(...provider.discover(context));
    }
    return results;
  }
}

export const defaultHostEndpointRegistry = new HostEndpointTransportRegistry();
