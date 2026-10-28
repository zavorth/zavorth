import { NextResponse } from 'next/server';
import { DesignConnectorsService } from '../../../../../../../domain/ecosystem/application/services/design-export/DesignConnectorsService.js';

export const runtime = 'nodejs';

/**
 * The connection cards' backend: GET answers every cataloged connection with
 * its live state, POST connects by writing the operator's token through the
 * connectors service (the token goes straight to the runtime, never through
 * a model conversation), and POST with {"disconnect": true} removes it.
 */
const connectors = new DesignConnectorsService();

export async function GET() {
  return NextResponse.json({ connections: connectors.list() });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'The connection request body must be valid JSON.' }, { status: 400 });
  }
  const candidate = rawBody as Record<string, unknown>;
  const service = typeof candidate.service === 'string' ? candidate.service : '';
  if (!service) {
    return NextResponse.json({ error: 'The connection request needs a "service" string.' }, { status: 400 });
  }

  if (candidate.disconnect === true) {
    const result = connectors.disconnect(service);
    return result.ok
      ? NextResponse.json({ ok: true, connected: false })
      : NextResponse.json({ error: (result as { ok: false; issues: string[] }).issues.join(' ') }, { status: 400 });
  }

  if (typeof candidate.token !== 'string') {
    return NextResponse.json({ error: 'The connection request needs a "token" string (or "disconnect": true).' }, { status: 400 });
  }

  const result = connectors.connect(service, candidate.token);
  return result.ok
    ? NextResponse.json({ ok: true, connected: true })
    : NextResponse.json({ error: (result as { ok: false; issues: string[] }).issues.join(' ') }, { status: 400 });
}
