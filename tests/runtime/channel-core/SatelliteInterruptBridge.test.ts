import { CrossSurfaceSatelliteBridgeService } from '../../../src/domain/surface/infrastructure/CrossSurfaceSatelliteBridgeService.js';
import { InterruptSteeringController } from '../../../src/domain/channels/infrastructure/channel-core/InterruptSteeringController.js';
import { bindSatelliteSteering } from '../../../src/domain/channels/infrastructure/channel-core/SatelliteInterruptBridge.js';
import { InterjectionQueue } from '../../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';

function authenticatedBridge(): { bridge: CrossSurfaceSatelliteBridgeService; connectionId: string } {
  const bridge = new CrossSurfaceSatelliteBridgeService('PAIR01');
  bridge.registerDevice('conn-1', () => undefined);
  bridge.handleClientMessage('conn-1', { type: 'auth', pairingToken: 'PAIR01', deviceName: 'probe' });
  return { bridge, connectionId: 'conn-1' };
}

describe('bindSatelliteSteering', () => {
  it('routes companion interrupt prompts through the canonical interrupt decision', () => {
    const { bridge, connectionId } = authenticatedBridge();
    const controller = new InterruptSteeringController();
    const abort = jest.fn();
    controller.registerSession('active-run', { abort });
    bindSatelliteSteering(bridge, controller);

    bridge.handleClientMessage(connectionId, { type: 'steering_prompt', text: 'stop now', priority: 'interrupt' });

    expect(abort).toHaveBeenCalledWith('steering.interrupt');
  });

  it('ignores companion interrupts when no session is registered', () => {
    const { bridge, connectionId } = authenticatedBridge();
    const controller = new InterruptSteeringController();
    const requestInterrupt = jest.spyOn(controller, 'requestInterrupt');
    bindSatelliteSteering(bridge, controller);

    bridge.handleClientMessage(connectionId, { type: 'steering_prompt', text: 'stop', priority: 'interrupt' });

    expect(requestInterrupt).toHaveBeenCalledWith(expect.objectContaining({
      surface: 'companion',
      isBusy: false,
      hasDraft: false,
    }));
  });

  it('enqueues normal steering prompts as companion interjections', () => {
    const { bridge, connectionId } = authenticatedBridge();
    const controller = new InterruptSteeringController();
    bindSatelliteSteering(bridge, controller);

    InterjectionQueue.dequeueAll();
    bridge.handleClientMessage(connectionId, { type: 'steering_prompt', text: 'focus on the tests', priority: 'normal' });

    expect(InterjectionQueue.hasPending()).toBe(true);
    InterjectionQueue.dequeueAll();
    expect(InterjectionQueue.hasPending()).toBe(false);
  });
});
