import {
  getPrimaryInteractionMode,
  isInteractiveWidgetSurface,
  isPlainTextSurface,
  isRichAppSurface,
  supportsAttachment,
  supportsButtonRows,
  supportsCopyToClipboard,
  supportsEphemeralNotice,
  supportsInlineButtons,
  supportsKeyboardShortcuts,
  supportsListPicker,
  supportsModalForm,
  supportsMultiSelect,
  supportsProgressFeedback,
  supportsQuickReplies,
  supportsReactions,
  supportsRichEmbedCard,
  supportsSelectMenu,
  supportsSlashCommands,
  supportsText,
  supportsThreadedFollowup,
  supportsUrlButton,
  supportsVoiceReply,
} from '../../../src/domain/surface/application/surface-affordance/SurfaceCapabilityPredicates.js';
import {
  registerSurfaceProfile,
  resetSurfaceProfileRegistryForTests,
  resolveSurfaceProfileForChannel,
} from '../../../src/domain/surface/application/surface-affordance/SurfaceProfileRegistry.js';

describe('Surface capability predicates (channel-agnostic)', () => {
  beforeEach(() => {
    resetSurfaceProfileRegistryForTests();
  });

  describe('plain text surfaces', () => {
    it('classifies chat-basic channels (whatsapp/signal) as plain text', () => {
      for (const channel of ['whatsapp', 'signal'] as const) {
        const profile = resolveSurfaceProfileForChannel(channel);
        expect(isPlainTextSurface(profile)).toBe(true);
        expect(isInteractiveWidgetSurface(profile)).toBe(false);
      }
    });

    it('classifies cli as plain text even though keyboard shortcuts are enabled', () => {
      const cli = resolveSurfaceProfileForChannel('cli');
      expect(isPlainTextSurface(cli)).toBe(true);
      expect(isInteractiveWidgetSurface(cli)).toBe(false);
      expect(supportsText(cli)).toBe(true);
      expect(supportsSlashCommands(cli)).toBe(true);
      expect(supportsKeyboardShortcuts(cli)).toBe(true);
    });
  });

  describe('interactive widget surfaces', () => {
    it('classifies chat-interactive channels (telegram/discord) as widget surfaces', () => {
      for (const channel of ['telegram', 'discord'] as const) {
        const profile = resolveSurfaceProfileForChannel(channel);
        expect(isInteractiveWidgetSurface(profile)).toBe(true);
        expect(isPlainTextSurface(profile)).toBe(false);
      }
    });

    it('treats limit-object affordance states as enabled', () => {
      const telegram = resolveSurfaceProfileForChannel('telegram');
      expect(supportsInlineButtons(telegram)).toBe(true);
      expect(isInteractiveWidgetSurface(telegram)).toBe(true);
    });

    it('derives from affordances, not from preset names', () => {
      const stripped = registerSurfaceProfile({
        id: 'telegram-text-only',
        channel: 'telegram',
        preset: 'chat-interactive',
        overrides: {
          affordances: {
            inline_buttons: false,
          },
        },
      });
      expect(isPlainTextSurface(stripped)).toBe(true);
      expect(isInteractiveWidgetSurface(stripped)).toBe(false);
    });
  });

  describe('rich app surfaces', () => {
    it('classifies rich-app channels (web/desktop) as rich surfaces', () => {
      for (const channel of ['web', 'desktop'] as const) {
        const profile = resolveSurfaceProfileForChannel(channel);
        expect(isRichAppSurface(profile)).toBe(true);
        expect(supportsModalForm(profile)).toBe(true);
        expect(supportsRichEmbedCard(profile)).toBe(true);
        expect(supportsCopyToClipboard(profile)).toBe(true);
      }
    });

    it('does not classify select_menu alone as a rich app', () => {
      const discord = resolveSurfaceProfileForChannel('discord');
      expect(supportsSelectMenu(discord)).toBe(true);
      expect(isRichAppSurface(discord)).toBe(false);

      const telegram = resolveSurfaceProfileForChannel('telegram');
      expect(isRichAppSurface(telegram)).toBe(false);
    });
  });

  describe('single-affordance predicates', () => {
    it('reflects chat-interactive affordances for telegram', () => {
      const telegram = resolveSurfaceProfileForChannel('telegram');
      expect(supportsReactions(telegram)).toBe(true);
      expect(supportsProgressFeedback(telegram)).toBe(true);
      expect(supportsVoiceReply(telegram)).toBe(true);
      expect(supportsAttachment(telegram)).toBe(true);
      expect(supportsUrlButton(telegram)).toBe(true);
      expect(supportsButtonRows(telegram)).toBe(true);
      expect(supportsSelectMenu(telegram)).toBe(false);
      expect(supportsModalForm(telegram)).toBe(false);
      expect(supportsQuickReplies(telegram)).toBe(false);
      expect(supportsListPicker(telegram)).toBe(false);
      expect(supportsMultiSelect(telegram)).toBe(false);
      expect(supportsEphemeralNotice(telegram)).toBe(false);
      expect(supportsCopyToClipboard(telegram)).toBe(false);
      expect(supportsKeyboardShortcuts(telegram)).toBe(false);
      expect(supportsThreadedFollowup(telegram)).toBe(false);
    });

    it('reflects chat-basic affordances for whatsapp', () => {
      const whatsapp = resolveSurfaceProfileForChannel('whatsapp');
      expect(supportsReactions(whatsapp)).toBe(false);
      expect(supportsProgressFeedback(whatsapp)).toBe(false);
      expect(supportsVoiceReply(whatsapp)).toBe(false);
      // The plugin manifest declares mediaAttachments: true; the surface
      // declaration reconciles with it. chat-basic keeps every other
      // interactive affordance off.
      expect(supportsAttachment(whatsapp)).toBe(true);
      expect(supportsUrlButton(whatsapp)).toBe(false);
      expect(supportsKeyboardShortcuts(whatsapp)).toBe(false);
    });

    it('reflects rich-app affordances for web', () => {
      const web = resolveSurfaceProfileForChannel('web');
      expect(supportsSelectMenu(web)).toBe(true);
      expect(supportsModalForm(web)).toBe(true);
      expect(supportsEphemeralNotice(web)).toBe(true);
      expect(supportsCopyToClipboard(web)).toBe(true);
      expect(supportsKeyboardShortcuts(web)).toBe(true);
      expect(supportsVoiceReply(web)).toBe(true);
      expect(supportsThreadedFollowup(web)).toBe(false);
    });
  });

  describe('getPrimaryInteractionMode', () => {
    it('returns text for chat-basic and cli fallback orders', () => {
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('whatsapp'))).toBe('text');
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('cli'))).toBe('text');
    });

    it('returns widgets for chat-interactive channels', () => {
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('telegram'))).toBe('widgets');
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('discord'))).toBe('widgets');
    });

    it('returns select for rich-app channels', () => {
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('web'))).toBe('select');
      expect(getPrimaryInteractionMode(resolveSurfaceProfileForChannel('desktop'))).toBe('select');
    });

    it('skips disabled affordances in the fallback order', () => {
      const stripped = registerSurfaceProfile({
        id: 'web-no-select',
        channel: 'web',
        preset: 'rich-app',
        overrides: {
          affordances: {
            select_menu: false,
            inline_buttons: false,
          },
        },
      });
      expect(getPrimaryInteractionMode(stripped)).toBe('text');
    });

    it('respects a custom fallback order with limit-object states', () => {
      const menuFirst = registerSurfaceProfile({
        id: 'menu-first',
        channel: 'telegram',
        preset: 'chat-interactive',
        overrides: {
          affordances: {
            select_menu: { maxTotal: 25 },
          },
          fallbackOrder: ['select_menu', 'inline_buttons', 'text'],
        },
      });
      expect(supportsSelectMenu(menuFirst)).toBe(true);
      expect(isInteractiveWidgetSurface(menuFirst)).toBe(true);
      expect(getPrimaryInteractionMode(menuFirst)).toBe('select');
    });
  });

  describe('null safety', () => {
    it('returns false for null and undefined profiles', () => {
      const missing: Parameters<typeof isPlainTextSurface>[0][] = [null, undefined];
      for (const profile of missing) {
        expect(isPlainTextSurface(profile)).toBe(false);
        expect(isInteractiveWidgetSurface(profile)).toBe(false);
        expect(isRichAppSurface(profile)).toBe(false);
        expect(supportsText(profile)).toBe(false);
        expect(supportsSelectMenu(profile)).toBe(false);
        expect(supportsModalForm(profile)).toBe(false);
        expect(supportsReactions(profile)).toBe(false);
        expect(supportsProgressFeedback(profile)).toBe(false);
        expect(supportsVoiceReply(profile)).toBe(false);
        expect(supportsKeyboardShortcuts(profile)).toBe(false);
        expect(supportsCopyToClipboard(profile)).toBe(false);
        expect(supportsUrlButton(profile)).toBe(false);
        expect(supportsEphemeralNotice(profile)).toBe(false);
        expect(supportsAttachment(profile)).toBe(false);
        expect(supportsThreadedFollowup(profile)).toBe(false);
      }
    });

    it('defaults the interaction mode to text for null and undefined', () => {
      expect(getPrimaryInteractionMode(null)).toBe('text');
      expect(getPrimaryInteractionMode(undefined)).toBe('text');
    });
  });
});
