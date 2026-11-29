import { NextResponse } from 'next/server';
import { requireControlAuth } from '@/lib/api/requireManagementAuth';
import { authorizeExperienceMutation } from '../../../experience/experienceRouteSupport';
import {
  askControlEngineExperience,
  ControlEngineUnavailableError,
} from '@/lib/controlEngineClient';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authError = await requireControlAuth(request);
  if (authError) return authError;

  // The body is read before the boundary runs, because the boundary compares
  // the resolved principal against any actor the body claims.
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const requestAuthority = await authorizeExperienceMutation(request, body);
  if (requestAuthority.ok === false) return requestAuthority.response;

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
        actorId: requestAuthority.actorId,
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