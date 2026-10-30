/**
 * IVncCredentialGenerator — interface for VNC credential generation.
 *
 * Implementations generate a strong VNC password and (optionally) a TLS
 * certificate for desktop sessions. The Zavorth core never imports concrete
 * implementations; it depends only on this port.
 */
import type { VncCredentials, VncCredentialOptions } from '../../application/VncCredentialGenerator.js';

export interface IVncCredentialGenerator {
  /**
   * Generates (or reuses existing) VNC credentials for an agent/session.
   * Never returns the same password for different agents.
   */
  getOrCreateCredentials(agentId: string): Promise<VncCredentials>;

  /**
   * Removes all credentials for an agent/session.
   */
  removeCredentials(agentId: string): Promise<void>;
}

export type { VncCredentials, VncCredentialOptions };
