/**
 * Bind the voice steering bridge to the live agent gateway so duplex voice
 * turns can steer active runs. Idempotent: rebinding replaces the previous
 * bridge; a gateway without the required surface disables steering honestly.
 */

import {
  createVoiceSteeringBridgeFromGateway,
  type VoiceSteeringBridge,
  type VoiceSteeringGatewayLike,
} from './VoiceSteeringBridge.js';
import {
  getVoiceMediaStreamDuplexService,
  setVoiceSteeringBridgeOnMediaService,
} from './VoiceMediaStreamDuplex.js';

let boundBridge: VoiceSteeringBridge | null = null;

/**
 * Build a steering bridge from the gateway and install it on the media duplex
 * service. Call once at bootstrap; later calls rebind cleanly.
 */
export function bindVoiceSteeringToAgentGateway(
  gateway: VoiceSteeringGatewayLike,
  projectRoot?: string,
): boolean {
  const bridge = createVoiceSteeringBridgeFromGateway(gateway, projectRoot);
  if (!bridge) {
    return false;
  }
  setVoiceSteeringBridgeOnMediaService(bridge);
  boundBridge = bridge;
  getVoiceMediaStreamDuplexService();
  return true;
}

export function getBoundVoiceSteeringBridge(): VoiceSteeringBridge | null {
  return boundBridge;
}

export function resetVoiceSteeringBindingForTests(): void {
  boundBridge = null;
}
