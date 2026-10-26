import {
  InterruptSteeringController,
  type InterruptSteeringEvent,
} from '../../../src/domain/channels/infrastructure/channel-core/InterruptSteeringController.js';

const FIXED_NOW = () => new Date('2026-09-29T12:00:00.000Z');

describe('InterruptSteeringController', () => {
  it('interrupts a busy surface without a draft and emits the steering.interrupt event', () => {
    const controller = new InterruptSteeringController({ now: FIXED_NOW });
    const abort = jest.fn();
    controller.registerSession('s1', { abort });
    const events: InterruptSteeringEvent[] = [];
    controller.onInterrupt((event) => events.push(event));

    const decision = controller.requestInterrupt({
      surface: 'cli-tui',
      sessionId: 's1',
      isBusy: true,
      hasDraft: false,
    });

    expect(decision.interrupted).toBe(true);
    expect(decision.reason).toBe('interrupted');
    expect(decision.preservedDraftText).toBeNull();
    expect(abort).toHaveBeenCalledWith('steering.interrupt');
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('steering.interrupt');
    expect(events[0]?.decision).toBe(decision);
  });

  it('refuses to interrupt while the composer holds a draft and preserves it verbatim', () => {
    const controller = new InterruptSteeringController({ now: FIXED_NOW });
    const abort = jest.fn();
    controller.registerSession('s1', { abort });
    const events: InterruptSteeringEvent[] = [];
    controller.onInterrupt((event) => events.push(event));

    const decision = controller.requestInterrupt({
      surface: 'cli-tui',
      sessionId: 's1',
      isBusy: true,
      hasDraft: true,
      draftText: 'half-written question',
    });

    expect(decision.interrupted).toBe(false);
    expect(decision.reason).toBe('draft-present');
    expect(decision.preservedDraftText).toBe('half-written question');
    expect(abort).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
  });

  it('does nothing when no run is busy', () => {
    const controller = new InterruptSteeringController({ now: FIXED_NOW });
    const abort = jest.fn();
    controller.registerSession('s1', { abort });

    const decision = controller.requestInterrupt({
      surface: 'cli-tui',
      sessionId: 's1',
      isBusy: false,
      hasDraft: false,
    });

    expect(decision.interrupted).toBe(false);
    expect(decision.reason).toBe('not-busy');
    expect(decision.preservedDraftText).toBeNull();
    expect(abort).not.toHaveBeenCalled();
  });

  it('registry disposer removes the session abort hook but the decision stays canonical', () => {
    const controller = new InterruptSteeringController();
    const abort = jest.fn();
    const dispose = controller.registerSession('s1', { abort });
    expect(controller.hasActiveSession('s1')).toBe(true);

    dispose();
    expect(controller.hasActiveSession('s1')).toBe(false);

    const decision = controller.requestInterrupt({
      surface: 'web-control',
      sessionId: 's1',
      isBusy: true,
      hasDraft: false,
    });

    expect(decision.interrupted).toBe(true);
    expect(abort).not.toHaveBeenCalled();
  });

  it('interrupts only the requested session', () => {
    const controller = new InterruptSteeringController();
    const abortA = jest.fn();
    const abortB = jest.fn();
    controller.registerSession('a', { abort: abortA });
    controller.registerSession('b', { abort: abortB });

    controller.requestInterrupt({
      surface: 'channel-gateway',
      sessionId: 'a',
      isBusy: true,
      hasDraft: false,
    });

    expect(abortA).toHaveBeenCalledTimes(1);
    expect(abortB).not.toHaveBeenCalled();
  });

  it('stamps decisions with the injected clock', () => {
    const controller = new InterruptSteeringController({ now: FIXED_NOW });
    const decision = controller.requestInterrupt({ surface: 'companion', isBusy: false, hasDraft: false });
    expect(decision.at).toBe('2026-09-29T12:00:00.000Z');
  });
});
