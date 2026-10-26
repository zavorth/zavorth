/**
 * A2A setup guidance — the operator-facing recipe the doctor and the setup
 * flows render. Honest steps only: the A2A channel needs a public URL, an
 * inbound token, and (optionally) configured peers.
 */

export const a2aSetupGuidance = {
  channelId: 'a2a' as const,
  displayName: 'A2A (Agent2Agent)',
  overview:
    'Join the open A2A agent network: foreign agents submit governed tasks to this runtime, ' +
    'and this runtime can submit tasks to configured peers.',
  requirements: [
    {
      kind: 'env' as const,
      name: 'A2A_ADVERTISED_URL',
      description: 'The public URL where this agent receives A2A JSON-RPC calls.',
      required: true,
      secret: false,
    },
    {
      kind: 'env' as const,
      name: 'A2A_INBOUND_TOKEN',
      description: 'The bearer token foreign agents must present.',
      required: true,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'A2A_PEERS',
      description:
        'Optional JSON array of peers this agent can initiate tasks with: ' +
        '[{"name":"helper","url":"https://helper.example/a2a","tokenEnv":"A2A_HELPER_TOKEN"}].',
      required: false,
      secret: false,
    },
  ],
  verifyCommands: ['/channels doctor a2a', '/status'],
  hints: [
    'The agent card is served at /.well-known/agent-card.json on the advertised host.',
    'Inbound tasks pass through the same approval spine as operator messages — dangerous actions stay gated.',
    'Peer outbound tokens live in their own env vars; A2A_PEERS references them by name.',
  ],
};
