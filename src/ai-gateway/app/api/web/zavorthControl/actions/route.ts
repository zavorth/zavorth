import { NextResponse } from 'next/server';
import {
  authorizeExperienceMutation,
  authorityDenialResponse,
  ensureExperienceAgentReady,
  getExperienceCoreService,
  readJsonBody,
} from '../../../experience/experienceRouteSupport';
import { ProviderConnectionTestService } from '../../../../../../domain/providers/application/services/ProviderConnectionTestService.js';
import { ZavorthChannelActionService } from '../../../../../../domain/channels/application/services/ZavorthChannelActionService.js';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = await readJsonBody(request);

  // One boundary for every action this route can perform: the actor is resolved
  // from the presented credential, and a body field naming a different actor is
  // refused before any provider, channel, or command effect runs.
  const authority = await authorizeExperienceMutation(request, body);
  if (authority.ok === false) return authority.response;

  await ensureExperienceAgentReady();

  const action = typeof body.action === 'string' ? body.action : '';
  const providerId = typeof body.providerId === 'string' ? body.providerId : null;

  if (action === 'provider.test' && providerId) {
    const result = await ProviderConnectionTestService.getInstance().testConnection(providerId);
    return NextResponse.json({ ok: result.ok, providerTest: result });
  }

  if (action === 'channel.execute') {
    const channelId = typeof body.channelId === 'string' ? body.channelId : '';
    const actionId = typeof body.actionId === 'string' ? body.actionId : '';
    if (!channelId || !actionId) {
      return NextResponse.json({ ok: false, error: 'channelId and actionId are required for channel.execute.' }, { status: 400 });
    }
    const declaredActor = typeof body.requestedBy === 'string' ? body.requestedBy.trim() : '';
    if (declaredActor && declaredActor !== authority.actorId) {
      return authorityDenialResponse({
        status: 403,
        type: 'forbidden',
        message: 'The declared actor is not the authenticated principal.',
      });
    }
    const result = await new ZavorthChannelActionService().execute({
      channelId,
      actionId,
      requestedBy: authority.actorId,
    });
    return NextResponse.json({ ok: true, channelResult: result });
  }

  const commandResult = await getExperienceCoreService().executeCommand({
    text: typeof body.text === 'string' ? body.text : action,
    userId: authority.actorId,
  });

  return NextResponse.json({
    ok: true,
    command: commandResult,
  });
}
