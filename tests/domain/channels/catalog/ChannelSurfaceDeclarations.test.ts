import { afterEach, describe, expect, it } from '@jest/globals';
import { CHANNEL_SURFACE_DECLARATIONS } from '../../../../src/domain/channels/catalog/ChannelSurfaceDeclarations.js';
import {
  findRegisteredSurfaceProfile,
  isAffordanceEnabled,
  registerSurfaceProfile,
  resetSurfaceProfileRegistryForTests,
  resolveSurfaceProfileForChannel,
} from '../../../../src/domain/surface/application/surface-affordance/SurfaceProfileRegistry.js';
import { toSurfaceProfileRegistration } from '../../../../src/domain/channels/application/plugins/ChannelSurfaceProfileRegistration.js';
import type { ChannelPluginSurfaceDeclaration } from '../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';
import { TELEGRAM_LABEL, TELEGRAM_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/telegram/surfaceDeclaration.js';
import { DISCORD_LABEL, DISCORD_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/discord/surfaceDeclaration.js';
import { WHATSAPP_LABEL, WHATSAPP_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/whatsapp/surfaceDeclaration.js';
import { SIGNAL_LABEL, SIGNAL_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/signal/surfaceDeclaration.js';
import { IMESSAGE_LABEL, IMESSAGE_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/imessage/surfaceDeclaration.js';
import { SLACK_LABEL, SLACK_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/slack/surfaceDeclaration.js';
import { TEAMS_LABEL, TEAMS_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/teams/surfaceDeclaration.js';
import { EMAIL_LABEL, EMAIL_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/email/surfaceDeclaration.js';
import { INSTAGRAM_LABEL, INSTAGRAM_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/instagram/surfaceDeclaration.js';
import { A2A_LABEL, A2A_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/a2a/surfaceDeclaration.js';
import { TWILIO_LABEL, TWILIO_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/twilio/surfaceDeclaration.js';
import { X_LABEL, X_SURFACE } from '../../../../src/domain/channels/infrastructure/plugins/x/surfaceDeclaration.js';

const PLUGIN_CHANNELS: ReadonlyArray<{
  readonly channel: string;
  readonly label: string;
  readonly declaration: ChannelPluginSurfaceDeclaration;
}> = [
  { channel: 'telegram', label: TELEGRAM_LABEL, declaration: TELEGRAM_SURFACE },
  { channel: 'discord', label: DISCORD_LABEL, declaration: DISCORD_SURFACE },
  { channel: 'whatsapp', label: WHATSAPP_LABEL, declaration: WHATSAPP_SURFACE },
  { channel: 'signal', label: SIGNAL_LABEL, declaration: SIGNAL_SURFACE },
  { channel: 'imessage', label: IMESSAGE_LABEL, declaration: IMESSAGE_SURFACE },
  { channel: 'slack', label: SLACK_LABEL, declaration: SLACK_SURFACE },
  { channel: 'teams', label: TEAMS_LABEL, declaration: TEAMS_SURFACE },
  { channel: 'email', label: EMAIL_LABEL, declaration: EMAIL_SURFACE },
  { channel: 'instagram', label: INSTAGRAM_LABEL, declaration: INSTAGRAM_SURFACE },
];

const BOOT_ONLY_CHANNELS: ReadonlyArray<{
  readonly channel: string;
  readonly label: string;
  readonly declaration: ChannelPluginSurfaceDeclaration;
}> = [
  { channel: 'a2a', label: A2A_LABEL, declaration: A2A_SURFACE },
  { channel: 'twilio', label: TWILIO_LABEL, declaration: TWILIO_SURFACE },
  { channel: 'x', label: X_LABEL, declaration: X_SURFACE },
];

describe('Channel surface single source of truth', () => {
  afterEach(() => {
    resetSurfaceProfileRegistryForTests();
  });

  it.each(PLUGIN_CHANNELS.map((entry) => [entry.channel, entry] as const))(
    '%s renders identically with and without plugin boot adoption',
    (_channel, entry) => {
      const withoutBoot = resolveSurfaceProfileForChannel(entry.channel);

      registerSurfaceProfile(
        toSurfaceProfileRegistration(entry.channel, entry.label, entry.declaration),
      );
      const withBoot = resolveSurfaceProfileForChannel(entry.channel);

      expect(withBoot).toEqual(withoutBoot);
    },
  );

  it.each(['whatsapp', 'signal', 'imessage', 'instagram'])(
    '%s declares text-first fallback for numbered choice projection',
    (channel) => {
      expect(resolveSurfaceProfileForChannel(channel).fallbackOrder).toEqual([
        'text',
        'slash_commands',
      ]);
    },
  );

  it('keeps the plugin-declared Discord text budget instead of the chat-interactive preset default', () => {
    const profile = resolveSurfaceProfileForChannel('discord');
    expect(profile.limits.maxTextLength).toBe(DISCORD_SURFACE.limits?.maxTextLength);
    expect(profile.limits.maxTextLength).toBe(2000);
    expect(profile.label).toBe(DISCORD_LABEL);
  });

  it('enables attachment on every channel whose declaration asks for it', () => {
    const declaring = PLUGIN_CHANNELS.filter(
      (entry) => entry.declaration.affordances?.attachment === true,
    );
    expect(declaring.length).toBeGreaterThan(0);
    for (const entry of declaring) {
      const profile = resolveSurfaceProfileForChannel(entry.channel);
      expect(isAffordanceEnabled(profile, 'attachment')).toBe(true);
    }
  });

  it('keeps plugin-declared labels and render targets', () => {
    for (const entry of PLUGIN_CHANNELS) {
      const catalogEntry = CHANNEL_SURFACE_DECLARATIONS[
        entry.channel as keyof typeof CHANNEL_SURFACE_DECLARATIONS
      ];
      expect(catalogEntry.declaration).toBe(entry.declaration);
      expect(catalogEntry.label).toBe(entry.label);
      const profile = resolveSurfaceProfileForChannel(entry.channel);
      expect(profile.label).toBe(entry.label);
      expect(profile.renderTarget).toBe(entry.declaration.renderTarget);
      expect(profile.nativeMode).toBe(entry.declaration.nativeMode);
      expect(profile.preset).toBe(entry.declaration.preset);
      if (entry.declaration.fallbackOrder) {
        expect(profile.fallbackOrder).toEqual(entry.declaration.fallbackOrder);
      }
    }
  });

  it.each(BOOT_ONLY_CHANNELS.map((entry) => [entry.channel, entry] as const))(
    '%s stays unregistered before boot and preserves its declaration when adopted',
    (_channel, entry) => {
      expect(CHANNEL_SURFACE_DECLARATIONS).not.toHaveProperty(entry.channel);
      expect(findRegisteredSurfaceProfile(entry.channel)).toBeNull();

      registerSurfaceProfile(
        toSurfaceProfileRegistration(entry.channel, entry.label, entry.declaration),
      );

      const adopted = findRegisteredSurfaceProfile(entry.channel);
      expect(adopted).toMatchObject({
        id: entry.channel,
        channel: entry.channel,
        label: entry.label,
        renderTarget: entry.declaration.renderTarget,
        nativeMode: entry.declaration.nativeMode,
        preset: entry.declaration.preset,
        metadata: entry.declaration.metadata,
      });
      expect(adopted?.affordances).toMatchObject(entry.declaration.affordances ?? {});
      expect(adopted?.limits).toMatchObject(entry.declaration.limits ?? {});
    },
  );
});
