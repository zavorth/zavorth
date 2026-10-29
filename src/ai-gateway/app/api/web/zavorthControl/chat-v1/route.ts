import { NextResponse } from 'next/server';
import { requireControlAuth } from '@/lib/api/requireManagementAuth';
import {
  askControlEngineExperience,
  ControlEngineUnavailableError,
} from '@/lib/controlEngineClient';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authError = await requireControlAuth(request);
  if (authError) return authError;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = typeof body['text'] === 'string' ? body['text'].trim() : '';
  if (!text) {
    return NextResponse.json({ ok: false, error: 'Field "text" is required.' }, { status: 400 });
  }

  try {
    const result = await askControlEngineExperience({
      text,
      responseProfile: typeof body['responseProfile'] === 'string' ? body['responseProfile'] : undefined,
      sessionId: typeof body['sessionId'] === 'string' ? body['sessionId'] : null,
      metadata: {
        source: 'api/web/zavorthControl/chat-v1',
        requestedBy: 'control-ui',
      },
    });

    if (!result.ok) {
      return NextResponse.json(result.chat, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      chat: {
        ...result.chat,
        receivedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    if (error instanceof ControlEngineUnavailableError) {
      return NextResponse.json(
        { ok: false, error: { code: 'ENGINE_UNAVAILABLE', message: error.message } },
        { status: 503 },
      );
    }
    throw error;
  }
}