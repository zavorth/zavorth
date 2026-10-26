/**
 * A2aAgentCard — Zavorth's public self-description on the A2A network.
 *
 * The card is the front door: a foreign agent discovers what Zavorth is,
 * where it lives, what it accepts, and how to authenticate. It is built
 * from the plugin's environment configuration — never hardcoded — so the
 * card always tells the truth about THIS runtime.
 */

import type { A2aAgentCard } from './A2aProtocol.js';
import type { A2aEnvironmentConfig } from './a2aEnvironmentConfig.js';

/** Zavorth's agent identity on the A2A network. */
export const A2A_AGENT_NAME = 'Zavorth';

export const A2A_AGENT_DESCRIPTION =
  'Zavorth — a governed agent. Executes tasks through a central approval spine: ' +
  'dangerous actions are gated by the operator regardless of who asked.';

const A2A_AGENT_SKILLS = [
  {
    id: 'conversational',
    name: 'Conversational task execution',
    description: 'Handles a peer message end-to-end: plans, executes with governance, replies with the result.',
  },
  {
    id: 'research',
    name: 'Research and synthesis',
    description: 'Investigates a topic and returns a synthesized report as the task artifact.',
  },
  {
    id: 'channel-relay',
    name: 'Channel relay',
    description: 'Can deliver results to the operator across every configured Zavorth channel.',
  },
];

export function buildA2aAgentCard(config: A2aEnvironmentConfig, agentVersion = '1.0.0'): A2aAgentCard {
  return {
    name: A2A_AGENT_NAME,
    description: A2A_AGENT_DESCRIPTION,
    url: config.advertisedUrl,
    version: agentVersion,
    capabilities: {
      streaming: true,
      pushNotifications: true,
      stateTransitionHistory: true,
    },
    defaultInputModes: ['text'],
    defaultOutputModes: ['text'],
    skills: config.exposeSkills ? A2A_AGENT_SKILLS : [],
    preferredTransport: 'JSONRPC',
    securitySchemes: {
      bearer: {
        type: 'http',
        scheme: 'bearer',
        description: 'Present the agreed bearer token in the Authorization header.',
      },
    },
  };
}

/** The well-known path where A2A agents look for the card. */
export const A2A_AGENT_CARD_WELL_KNOWN_PATH = '/.well-known/agent-card.json';
