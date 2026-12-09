import { describe, expect, it } from '@jest/globals';
import {
  MultimodalMediaGenerationService,
  type IMediaGenerationAdapter,
} from '../../../src/domain/studio/application/MultimodalMediaGenerationService.js';
import { InteractiveTuiSessionBridge } from '../../../src/domain/surface/presentation/tui/InteractiveTuiSessionBridge.js';
import { LinkUnderstandingService } from '../../../src/domain/retrieval/application/LinkUnderstandingService.js';
import { ExecutionTrajectoryService } from '../../../src/domain/observability/application/ExecutionTrajectoryService.js';
import { UnifiedRealtimeTranscriptionService } from '../../../src/domain/meeting/application/UnifiedRealtimeTranscriptionService.js';

describe('Canonical Cockpit Migration Capabilities (C1, C2, C3)', () => {
  it('C1: routes multimodal media generation local-first with zero vendor lock-in', async () => {
    const service = new MultimodalMediaGenerationService();
    const degraded = await service.generate({ modality: 'music', prompt: 'ambient synth focus' });
    expect(degraded.status).toBe('degraded');

    const localAdapter: IMediaGenerationAdapter = {
      id: 'local-audio-gen',
      label: 'Local Audio Engine',
      supportedModalities: ['music'],
      isLocal: true,
      async generate(req) {
        return {
          id: 'media_test_1',
          modality: req.modality,
          providerId: 'local-audio-gen',
          status: 'completed',
          prompt: req.prompt,
          mimeType: 'audio/mpeg',
          outputUrl: 'file:///tmp/track.mp3',
          createdAt: new Date().toISOString(),
          notes: 'Generated locally',
        };
      },
    };
    service.registerAdapter(localAdapter);
    const result = await service.generate({ modality: 'music', prompt: 'ambient synth focus' });
    expect(result.status).toBe('completed');
    expect(result.providerId).toBe('local-audio-gen');
  });

  it('C1: handles slash commands and gateway dispatch in InteractiveTuiSessionBridge', async () => {
    const tui = new InteractiveTuiSessionBridge({
      initialModel: 'auto',
      dispatch: async (prompt, _sid, model) => `Echo(${model}): ${prompt}`,
    });
    const switchRes = await tui.submitInput('/model local-qwen');
    expect(switchRes.role).toBe('system');
    expect(switchRes.content).toContain('local-qwen');

    const reply = await tui.submitInput('Hello Zavorth');
    expect(reply.role).toBe('assistant');
    expect(reply.content).toBe('Echo(local-qwen): Hello Zavorth');
    expect(tui.getSnapshot().turns.length).toBe(3);
  });

  it('C2: inspects public URL metadata and records supervised HTTP captures', async () => {
    const linkService = new LinkUnderstandingService({
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'https://example.com/post',
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
        text: async () =>
          '<html><head><title>Zavorth Architecture</title><meta name="description" content="Unified governed runtime"></head></html>',
      }),
    });
    const preview = await linkService.inspect({ url: 'https://example.com/post' });
    expect(preview.ok).toBe(true);
    expect(preview.title).toBe('Zavorth Architecture');
    expect(preview.description).toBe('Unified governed runtime');
    expect(linkService.listRecentCaptures().length).toBe(1);
  });

  it('C2: records execution trajectory nodes and aggregates session cards', () => {
    const traj = new ExecutionTrajectoryService();
    traj.recordStep({ sessionId: 'sess-1', sessionTitle: 'Refactor Auth', kind: 'plan', label: 'Draft plan' });
    traj.recordStep({ sessionId: 'sess-1', kind: 'tool', label: 'Run Jest', latencyMs: 420 });
    expect(traj.getTrajectory('sess-1').length).toBe(2);
    const cards = traj.listSessionCards();
    expect(cards.length).toBe(1);
    expect(cards[0]?.stepCount).toBe(2);
  });

  it('C3: manages unified realtime transcription lifecycle and segments', () => {
    const tx = new UnifiedRealtimeTranscriptionService();
    const session = tx.startSession({ source: 'live-talk', language: 'pt-BR', title: 'Daily Sync' });
    expect(session.status).toBe('active');

    const seg = tx.appendSegment(session.id, { speaker: 'User', text: 'Vamos revisar o plano.' });
    expect(seg?.text).toBe('Vamos revisar o plano.');

    const stopped = tx.stopSession(session.id);
    expect(stopped?.status).toBe('stopped');
    expect(stopped?.segments.length).toBe(1);
  });
});
