import { NextResponse } from 'next/server';
import { requireStrictManagementAuth } from '@/lib/api/requireManagementAuth';
import { SessionPersistenceService } from '../../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { SessionForkRuntimeUnavailableError } from '../../../../../shared/infrastructure/storage/SessionForkRuntime.js';

type Context = { params: Promise<{ sessionId: string }> };

export async function GET(request: Request, { params }: Context) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;
  const { sessionId } = await params;
  const session = SessionPersistenceService.getSession(sessionId);
  return session ? NextResponse.json({ session }) : NextResponse.json({ error: 'Session not found' }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Context) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;
  const { sessionId } = await params;
  const body = await request.json();
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 });
  const session = SessionPersistenceService.updateSession(sessionId, { title });
  return session ? NextResponse.json({ ok: true, action: 'rename', session, receipt: { id: `session-rename-${sessionId}`, status: 'applied', action: 'rename' } }) : NextResponse.json({ error: 'Session not found' }, { status: 404 });
}

export async function POST(request: Request, { params }: Context) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;
  const { sessionId } = await params;
  const body = await request.json().catch(() => ({}));
  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'resume';
  const session = SessionPersistenceService.getSession(sessionId);
  if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
  if (action === 'fork') {
    try {
      const forked = SessionPersistenceService.forkSession(sessionId, {
        ...(typeof body.title === 'string' && body.title.trim()
          ? { title: body.title.trim() }
          : {}),
        surface: 'gateway',
      });
      return NextResponse.json({ ok: Boolean(forked), action, session: forked, receipt: { id: `session-fork-${sessionId}`, status: forked ? 'applied' : 'not_found', action } });
    } catch (error: unknown) {
      if (error instanceof SessionForkRuntimeUnavailableError) {
        return NextResponse.json(
          {
            error: 'The session fork runtime is unavailable.',
            code: 'session-fork-runtime-unavailable',
          },
          { status: 503 },
        );
      }
      throw error;
    }
  }
  if (action === 'archive') {
    const archived = SessionPersistenceService.archiveSession(sessionId, 'operator');
    return NextResponse.json({ ok: Boolean(archived), action, session: archived, receipt: { id: `session-archive-${sessionId}`, status: archived ? 'applied' : 'not_found', action } });
  }
  if (action === 'unarchive') {
    const restored = SessionPersistenceService.unarchiveSession(sessionId);
    return NextResponse.json({ ok: Boolean(restored), action: 'archive', session: restored, receipt: { id: `session-unarchive-${sessionId}`, status: restored ? 'applied' : 'not_found', action: 'archive' } });
  }
  if (action === 'resume') {
    return NextResponse.json({ ok: true, action, session, receipt: { id: `session-resume-${sessionId}`, status: 'applied', action } });
  }
  return NextResponse.json({ error: 'Unsupported session action' }, { status: 400 });
}

export async function DELETE(request: Request, { params }: Context) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;
  const { sessionId } = await params;
  const deleted = SessionPersistenceService.deleteSession(sessionId);
  return NextResponse.json({ ok: deleted, action: 'delete', session: null, receipt: { id: `session-delete-${sessionId}`, status: deleted ? 'applied' : 'not_found', action: 'delete' } });
}
