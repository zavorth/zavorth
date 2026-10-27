/**
 * X setup guidance — the operator-facing recipe the doctor and setup flows
 * render. Honest steps: a bearer token to listen, an OAuth 1.0a user
 * context to speak.
 */

export const xSetupGuidance = {
  channelId: 'x' as const,
  displayName: 'X (Twitter)',
  overview:
    'Give the agent a public face: it listens for mentions of the linked account and answers as public reply tweets, ' +
    'with the same approval spine as every operator channel.',
  requirements: [
    {
      kind: 'env' as const,
      name: 'X_BEARER_TOKEN',
      description: 'The app-only bearer token (reads the mentions timeline).',
      required: true,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'X_API_KEY',
      description: 'The API key (OAuth 1.0a consumer key) — needed to post replies.',
      required: false,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'X_API_SECRET',
      description: 'The API key secret (OAuth 1.0a consumer secret).',
      required: false,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'X_ACCESS_TOKEN',
      description: 'The user access token that authorizes posting as the linked account.',
      required: false,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'X_ACCESS_TOKEN_SECRET',
      description: 'The user access token secret.',
      required: false,
      secret: true,
    },
    {
      kind: 'env' as const,
      name: 'X_MENTIONS_POLL_MS',
      description: 'Poll interval for mentions (default 30000).',
      required: false,
      secret: false,
    },
  ],
  verifyCommands: ['/channels doctor x', '/status'],
  hints: [
    'Replies are PUBLIC — the channel inherits the same approval spine; dangerous actions stay gated.',
    'The mentions poller starts with the gateway and retries failed ticks without dying.',
    'Rate limits: the poller reads at most 25 mentions per tick.',
  ],
};
