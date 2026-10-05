import {
  getDefaultCapabilityRegistry,
  resetDefaultCapabilityRegistry,
} from '../../src/capabilities/CapabilityRegistry';
import { GOVERNANCE_CAPABILITIES } from '../../src/capabilities/definitions/governance';
import {
  CHANNEL_COMMAND_CATALOG,
  KNOWN_COMMANDS,
  resolveCommandAlias,
} from '../../src/domain/channels/application/commands/ChannelCommandCatalog';

describe('governance capabilities (selfmod in the central registry)', () => {
  beforeEach(() => {
    resetDefaultCapabilityRegistry();
  });

  it('declares /selfmod once via the capability registry', () => {
    expect(GOVERNANCE_CAPABILITIES).toHaveLength(1);
    const capability = GOVERNANCE_CAPABILITIES[0];
    expect(capability.command).toEqual(
      expect.objectContaining({
        command: 'selfmod',
        aliases: ['selfmodify'],
        section: 'execution',
        hidden: false,
        privateMenu: true,
        groupMenu: false,
        handler_action: null,
      }),
    );
  });

  it('surfaces /selfmod in the channel command catalog exactly once', () => {
    const matches = CHANNEL_COMMAND_CATALOG.filter((entry) => entry.command === 'selfmod');
    expect(matches).toHaveLength(1);
    expect(matches[0].usage).toContain('preview <file> -- <instruction>');
    expect(matches[0].usage).not.toContain('apply');
    expect(KNOWN_COMMANDS.has('/selfmod')).toBe(true);
  });

  it('keeps /selfmod discoverable: catalog listing and private menu, never group menus', () => {
    const matches = CHANNEL_COMMAND_CATALOG.filter((entry) => entry.command === 'selfmod');
    expect(matches).toHaveLength(1);
    expect(matches[0].hidden).toBeFalsy();
    expect(matches[0].privateMenu).toBe(true);
    expect(matches[0].groupMenu).toBe(false);
  });

  it('resolves the /selfmodify alias through the shared alias map', () => {
    expect(resolveCommandAlias('/selfmodify')).toBe('/selfmod');
  });

  it('finds the capability by command and by alias in the registry', () => {
    const registry = getDefaultCapabilityRegistry();
    expect(registry.findByCommand('/selfmod')?.id).toBe('command-selfmod');
    expect(registry.findByCommand('/selfmodify')?.id).toBe('command-selfmod');
  });
});
