import {
  projectSemanticCard,
  projectSemanticCardForChannel,
  resolveProjectionMode,
  SEMANTIC_CARD_CONTRACT_VERSION,
  type SemanticCard,
  type SemanticControl,
} from '../../../src/domain/surface/application/surface-projection/index.js';
import {
  CLI_SURFACE_PROFILE,
  resolveSurfaceProfileForChannel,
} from '../../../src/domain/surface/application/surface-affordance/index.js';

// Channel surfaces are declared by their plugins and adopted at registration.
// Resolve them at run time instead of snapshotting at import.
const TELEGRAM_SURFACE_PROFILE = resolveSurfaceProfileForChannel('telegram');

function challengeCard(): SemanticCard {
  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: 'challenge-breakglass-1',
    intent: 'approval',
    title: 'Break-glass activation requested',
    summary: 'Elevated auto-approval with hard stops intact',
    tone: 'danger',
    bodyText: 'The activation window closes automatically.',
    controls: [
      {
        kind: 'code_entry',
        id: 'breakglass-code-entry',
        label: 'Confirmation',
        placeholder: 'type the exact confirmation phrase',
        command: '/confirm break-glass',
      },
      {
        kind: 'confirm',
        id: 'breakglass-ack',
        purpose: 'safety',
        confirmLabel: 'Acknowledge hard stops',
        cancelLabel: 'Abort',
        confirmCommand: '/breakglass ack',
        cancelCommand: '/breakglass abort',
      },
    ],
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    ownerOnly: true,
    metadata: { riskLevel: 'critical' },
  };
}

describe('SemanticCard code_entry + challenge card fields', () => {
  it('projects a command-kind action carrying the manual confirmation path on button surfaces', () => {
    const projected = projectSemanticCard(challengeCard(), TELEGRAM_SURFACE_PROFILE);

    const entryAction = projected.actions.find((action) => action.id === 'breakglass-code-entry');
    expect(entryAction).toBeDefined();
    expect(entryAction?.kind).toBe('command');
    expect(entryAction?.command).toBe('/confirm break-glass');
    expect(entryAction?.description).toBe('type the exact confirmation phrase');
    expect(projected.text).toContain('send "/confirm break-glass <text>"');
  });

  it('keeps the manual instruction and the action on text-first surfaces (nothing dropped)', () => {
    const projected = projectSemanticCardForChannel(challengeCard(), 'whatsapp');

    expect(projected.text).toContain('send "/confirm break-glass <text>"');
    const entryAction = projected.actions.find((action) => action.id === 'breakglass-code-entry');
    expect(entryAction).toBeDefined();
    expect(entryAction?.command).toBe('/confirm break-glass');
  });

  it('card-level expiresAt and ownerOnly ride through the embedded semantic card untouched', () => {
    const card = challengeCard();
    const projected = projectSemanticCard(card, CLI_SURFACE_PROFILE);
    const embedded = projected.surfaceResponse.metadata.semanticCard as SemanticCard;

    expect(embedded.expiresAt).toBe(card.expiresAt);
    expect(embedded.ownerOnly).toBe(true);
    expect(embedded.metadata).toMatchObject({ riskLevel: 'critical' });
  });

  it('resolveProjectionMode maps code_entry to slash_commands when available and text_only otherwise', () => {
    const control: SemanticControl = challengeCard().controls[0];

    expect(resolveProjectionMode(control, CLI_SURFACE_PROFILE)).toBe('slash_commands');
    expect(
      resolveProjectionMode(control, { affordances: {}, fallbackOrder: [] }),
    ).toBe('text_only');
  });

  it('existing control kinds still project unchanged next to code_entry (no regression)', () => {
    const projected = projectSemanticCard(challengeCard(), TELEGRAM_SURFACE_PROFILE);

    const ackConfirm = projected.actions.find((action) => action.id === 'breakglass-ack:confirm');
    const ackCancel = projected.actions.find((action) => action.id === 'breakglass-ack:cancel');
    expect(ackConfirm?.command).toBe('/breakglass ack');
    expect(ackCancel?.command).toBe('/breakglass abort');
  });
});
