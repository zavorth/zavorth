/**
 * The connection catalog — every connectable cloud service, in one place.
 *
 * A connection is a deliberate user act: a token the operator provides, a
 * file the runtime reads, an approval before anything leaves the machine.
 * This catalog is the single registry of what can be connected today;
 * a future service joins HERE - its card, its connect steps and its status
 * flow from the same data to every surface, with no per-surface lists.
 *
 * The brand key is the well-known simple-icons slug (googleslides, canva):
 * surfaces render the official mark from the open icon library - never an
 * invented glyph.
 */

export const ZAVORTH_DESIGN_CONNECTION_CATALOG_VERSION = '2026-10-25.design-connection-v1' as const;

export interface DesignConnectionDefinition {
  readonly id: string;
  /** The operator-facing name, e.g. "Google Slides". */
  readonly label: string;
  /** The simple-icons slug for the official brand mark. */
  readonly brandIcon: string;
  /** One honest sentence about what connecting enables. */
  readonly description: string;
  /** The product's own site - the identity ladder's favicon rung for any
   *  brand whose glyph is not shippable (the Canva trademark case). */
  readonly homepage: string;
  /** Where the operator obtains a token, in plain language. */
  readonly tokenHint: string;
}

export const DESIGN_CONNECTIONS: readonly DesignConnectionDefinition[] = [
  {
    id: 'google-slides',
    label: 'Google Slides',
    brandIcon: 'googleslides',
    description: 'Delivers the branded deck straight into your Google account, converted to Slides.',
    homepage: 'https://slides.google.com',
    tokenHint: 'In the Google Cloud console: create a project, enable the Google Drive API, create an OAuth client, then get your access token.',
  },
  {
    id: 'canva',
    label: 'Canva',
    brandIcon: 'canva',
    description: 'Submits the deck for import into your Canva designs from its share link.',
    homepage: 'https://www.canva.com',
    tokenHint: 'In the Canva developer portal (canva.dev): create an app and copy its access token.',
  },
];

export function findDesignConnection(id: string): DesignConnectionDefinition | null {
  return DESIGN_CONNECTIONS.find((entry) => entry.id === id) ?? null;
}

/** The card protocol payload any chat surface can render, unchanged. */
export interface DesignConnectionCardPayload {
  readonly type: 'zavorth-connection';
  readonly service: string;
  readonly label: string;
  readonly brandIcon: string;
  readonly description: string;
  readonly homepage: string;
  readonly connected: boolean;
  readonly tokenHint: string;
}

export function buildConnectionCardPayload(
  definition: DesignConnectionDefinition,
  connected: boolean,
): DesignConnectionCardPayload {
  return {
    type: 'zavorth-connection',
    service: definition.id,
    label: definition.label,
    brandIcon: definition.brandIcon,
    description: definition.description,
    homepage: definition.homepage,
    connected,
    tokenHint: definition.tokenHint,
  };
}

/**
 * The chat-protocol block: a fenced ```zavorth-connection section the chat
 * renderers detect and replace with the connection card. Plain surfaces
 * (CLI, raw text) simply show the readable text around it.
 */
export function formatConnectionCardBlock(payload: DesignConnectionCardPayload): string {
  return '```zavorth-connection\n' + JSON.stringify(payload, null, 2) + '\n```';
}

export function parseConnectionCardBlock(
  text: string,
): DesignConnectionCardPayload | null {
  const match = /```zavorth-connection\r?\n([\s\S]*?)\r?\n```/.exec(text);
  if (!match) {
    return null;
  }
  try {
    const parsed = JSON.parse(match[1]) as Partial<DesignConnectionCardPayload>;
    if (parsed.type !== 'zavorth-connection' || typeof parsed.service !== 'string') {
      return null;
    }
    return {
      type: 'zavorth-connection',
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
