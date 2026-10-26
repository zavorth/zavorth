/**
 * The design connection card — the chat wire protocol for "this connection
 * is not made yet".
 *
 * The domain tool emits a fenced `zavorth-connection` JSON block inside its
 * readable answer. A chat that can render a card swaps the block for its
 * connection card; a plain surface shows the readable text around it. Both
 * truths, one message.
 *
 * This is the desktop's leg of that protocol: it parses what the tool
 * emitted. The emitter and the protocol's source of truth live in the
 * Zavorth domain (`DesignConnectionCatalog.ts`); like every wire between
 * separately installed packages, the two sides pin the same frozen block
 * bytes in their suites, so a serialization change on either side fails
 * its own gate instead of drifting silently.
 */

export const ZAVORTH_CONNECTION_CARD_FENCE = 'zavorth-connection' as const;

export interface DesignConnectionCardPayload {
  readonly type: typeof ZAVORTH_CONNECTION_CARD_FENCE;
  readonly service: string;
  readonly label: string;
  readonly brandIcon: string;
  readonly description: string;
  readonly homepage: string;
  readonly connected: boolean;
  readonly tokenHint: string;
}

/**
 * The exact wire bytes both sides pin in their contract suites — the
 * protocol's spec sheet, frozen so neither serialization can drift.
 */
export const FROZEN_CONNECTION_CARD_BLOCK = [
  '```zavorth-connection',
  '{',
  '  "type": "zavorth-connection",',
  '  "service": "google-slides",',
  '  "label": "Google Slides",',
  '  "brandIcon": "googleslides",',
  '  "description": "Delivers the branded deck straight into your Google account, converted to Slides.",',
  '  "homepage": "https://slides.google.com",',
  '  "connected": false,',
  '  "tokenHint": "In the Google Cloud console: create a project, enable the Google Drive API, create an OAuth client, then get your access token."',
  '}',
  '```',
].join('\n');

/**
 * Reads the card payload out of a tool answer. A block that is absent,
 * malformed or foreign-shaped answers null — the caller keeps its plain
 * rendering; nothing is ever guessed into a card.
 */
export function parseDesignConnectionCardBlock(text: string): DesignConnectionCardPayload | null {
  const fence = '```' + ZAVORTH_CONNECTION_CARD_FENCE;
  const match = new RegExp(fence + '\\r?\\n([\\s\\S]*?)\\r?\\n```').exec(text);
  if (!match) {
    return null;
  }
  try {
    const parsed = JSON.parse(match[1]) as Partial<DesignConnectionCardPayload>;
    if (parsed.type !== ZAVORTH_CONNECTION_CARD_FENCE || typeof parsed.service !== 'string') {
      return null;
    }
    return {
      type: ZAVORTH_CONNECTION_CARD_FENCE,
      service: parsed.service,
      label: typeof parsed.label === 'string' ? parsed.label : parsed.service,
      brandIcon: typeof parsed.brandIcon === 'string' ? parsed.brandIcon : 'questioncircle',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      homepage: typeof parsed.homepage === 'string' ? parsed.homepage : '',
      connected: parsed.connected === true,
      tokenHint: typeof parsed.tokenHint === 'string' ? parsed.tokenHint : '',
    };
  } catch {
    return null;
  }
}
