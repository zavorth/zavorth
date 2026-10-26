import { NextResponse } from 'next/server';
import { requireControlAuth } from '@/lib/api/requireManagementAuth';
import {
  ensureExperienceAgentReady,
  getExperienceCoreService,
} from '../../../experience/experienceRouteSupport';
import { ProviderConnectionTestService } from '../../../../../../domain/providers/application/services/ProviderConnectionTestService.js';
import { ZavorthChannelActionService } from '../../../../../../domain/channels/application/services/ZavorthChannelActionService.js';
import { readJsonBody } from '../../../experience/experienceRouteSupport';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authError = await requireControlAuth(request);
  if (authError) return authError;

  await ensureExperienceAgentReady();

  const body = await readJsonBody(request);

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
    const result = await new ZavorthChannelActionService().execute({
      channelId,
      actionId,
      ...(typeof body.requestedBy === 'string' ? { requestedBy: body.requestedBy } : {}),
    });
    return NextResponse.json({ ok: true, channelResult: result });
  }

  const commandResult = await getExperienceCoreService().executeCommand({
    text: typeof body.text === 'string' ? body.text : action,
  });

  return NextResponse.json({
    ok: true,
    command: commandResult,
  });
}
