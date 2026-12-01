import type { DesktopGatewayProfile } from './DesktopProfileRegistry.js';

type RealtimeTicketProfile = Pick<DesktopGatewayProfile, 'url' | 'httpUrl' | 'token'>;

function readTicket(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || !('ticket' in payload)) return null;
  return typeof payload.ticket === 'string' && payload.ticket.trim()
    ? payload.ticket
    : null;
}

export async function issueGatewayRealtimeTicket(
  profile: RealtimeTicketProfile,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const token = profile.token?.trim();
  if (!token) return null;

  const httpBase = (profile.httpUrl ?? new URL(profile.url.replace(/^ws/, 'http')).origin)
    .replace(/\/+$/, '');
  const response = await fetchImpl(`${httpBase}/api/auth/ticket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`Gateway realtime ticket request failed with HTTP ${response.status}`);
  }

  const ticket = readTicket(await response.json());
  if (!ticket) {
    throw new Error('Gateway realtime ticket response did not return a ticket');
  }
  return ticket;
}
