import { InterjectionQueue } from '../../../execution/infrastructure/agent/InterjectionQueue.js';
import type { InterruptSteeringController } from './InterruptSteeringController.js';

type SatelliteBridgeLike = {
  onSteeringPrompt(handler: (text: string, priority: 'normal' | 'interrupt') => void): void;
};

/**
 * Wires the companion satellite steering contract to the canonical interrupt
 * controller. Interrupt prompts request the universal interrupt gesture
 * (broadcast: companions carry no session context), and normal prompts flow as
 * operator interjections into the active run.
 */
export function bindSatelliteSteering(
  bridge: SatelliteBridgeLike,
  controller: Pick<InterruptSteeringController, 'requestInterrupt' | 'hasActiveSession'>,
): void {
  bridge.onSteeringPrompt((text, priority) => {
    if (priority === 'interrupt') {
      controller.requestInterrupt({
        surface: 'companion',
        isBusy: controller.hasActiveSession(),
        hasDraft: false,
      });
      return;
    }
    const note = String(text || '').trim();
    if (note) {
      InterjectionQueue.enqueue(note, 'companion');
    }
  });
}
