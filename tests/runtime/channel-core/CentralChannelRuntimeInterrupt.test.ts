import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { InterruptSteeringController } from '../../../src/domain/channels/infrastructure/channel-core/InterruptSteeringController.js';
import type { ChannelSessionContext } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';

const SESSION: ChannelSessionContext = {
  sessionId: 'interrupt-test-session',
  channelId: 'cli',
  actor: {
    actorId: 'operator',
    channelUserId: 'operator',
    surface: 'cli',
    roles: ['operator'],
  },
  chatId: 'interrupt-test-session',
};

describe('CentralChannelRuntimeService global interrupt steering', () => {
  it('registers the in-flight dispatch so an interrupt gesture aborts the orchestrator signal', async () => {
    const interruptSteering = new InterruptSteeringController();
    const seenSignals: Array<AbortSignal | undefined> = [];
    let releaseDispatch!: (value: { text: string }) => void;

    const orchestrator: CentralAgentOrchestratorPort = {
      processMessage: async (context) => {
        seenSignals.push(context.signal);
        return new Promise((resolve) => {
          releaseDispatch = () => resolve({ text: 'dispatch done' });
        });
      },
    };

    const runtime = new CentralChannelRuntimeService({ orchestrator, interruptSteering });
    const dispatchPromise = runtime.dispatchToAgent(SESSION, { text: 'hello channels' });

    // While the dispatch is in flight the session is registered and interruptible.
    expect(interruptSteering.hasActiveSession(SESSION.sessionId)).toBe(true);

    const decision = interruptSteering.requestInterrupt({
      surface: 'companion',
      sessionId: SESSION.sessionId,
      isBusy: true,
      hasDraft: false,
    });
    expect(decision.interrupted).toBe(true);
    expect(seenSignals[0]?.aborted).toBe(true);

    releaseDispatch();
    const response = await dispatchPromise;
    expect(response.text).toBe('dispatch done');

    // The dispatch ends: the session registration is disposed.
    expect(interruptSteering.hasActiveSession(SESSION.sessionId)).toBe(false);
  });

  it('still passes an abort signal when steering is explicitly disabled', async () => {
    const seenSignals: Array<AbortSignal | undefined> = [];
    const orchestrator: CentralAgentOrchestratorPort = {
      processMessage: async (context) => {
        seenSignals.push(context.signal);
        return { text: 'quiet dispatch done' };
      },
    };

    const runtime = new CentralChannelRuntimeService({ orchestrator, interruptSteering: null });
    const response = await runtime.dispatchToAgent(SESSION, { text: 'hello' });

    expect(response.text).toBe('quiet dispatch done');
    expect(seenSignals[0]).toBeDefined();
    expect(seenSignals[0]?.aborted).toBe(false);
  });
});
