import { describe, expect, it } from '@jest/globals';
import {
  getSharedSurfaceCommandContract,
  isCommandRegisteredForSurface,
  isSharedSurfaceCommandType,
  isSharedSurfaceServiceCommandType,
} from '../../../../../../src/domain/channels/domain/contracts/SharedSurfaceCommandContract.js';
import {
  listTelegramScopedCommands,
  TELEGRAM_FUN_COMMANDS,
  TELEGRAM_GROUP_ADMIN_BINDINGS,
  TELEGRAM_PRIVATE_BINDINGS,
  type TelegramCommandBinding,
} from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/bot-gateway/TelegramCommandBindings.js';
// The telegram plugin registers its channel-local commands (plugin → center).
import '../../../../../../src/domain/channels/infrastructure/plugins/telegram/registerChannelGateway.js';

function assertNoDuplicateCommands(bindings: TelegramCommandBinding[], label: string): void {
  const seen = new Set<string>();
  for (const binding of bindings) {
    expect(seen.has(binding.command)).toBe(false);
    seen.add(binding.command);
  }
  expect(seen.size).toBe(bindings.length);
  expect(label.length).toBeGreaterThan(0);
}

describe('Telegram command bindings catalog (single source)', () => {
  it('has no duplicate commands inside any binding pool', () => {
    assertNoDuplicateCommands(TELEGRAM_PRIVATE_BINDINGS, 'private');
    assertNoDuplicateCommands(TELEGRAM_GROUP_ADMIN_BINDINGS, 'group-admin');
  });

  it('does not overlap pools (fun ∉ private, admin ∉ private)', () => {
    const privateCommands = new Set(TELEGRAM_PRIVATE_BINDINGS.map((b) => b.command));
    for (const command of TELEGRAM_FUN_COMMANDS) {
      expect(privateCommands.has(command)).toBe(false);
    }
    for (const binding of TELEGRAM_GROUP_ADMIN_BINDINGS) {
      expect(privateCommands.has(binding.command)).toBe(false);
    }
  });

  it('every scoped telegram command is registered in the shared contract for telegram', () => {
    const contract = getSharedSurfaceCommandContract();
    const contractCommands = new Set(contract.map((entry) => entry.commandType));
    for (const command of listTelegramScopedCommands()) {
      expect(contractCommands.has(command)).toBe(true);
    }
  });

  it('channel-local entries are scoped to telegram and excluded from shared-service claims', () => {
    const contract = getSharedSurfaceCommandContract();
    for (const entry of contract.filter((item) => item.handler === 'channel-local')) {
      expect(entry.surfaces).toEqual(['telegram']);
      expect(isSharedSurfaceServiceCommandType(entry.commandType)).toBe(false);
    }
  });

  it('scoped commands are visible for telegram and invisible elsewhere', () => {
    expect(isCommandRegisteredForSurface('/ban', 'telegram')).toBe(true);
    expect(isCommandRegisteredForSurface('/ban', 'slack')).toBe(false);
    expect(isCommandRegisteredForSurface('/help', 'slack')).toBe(true);
    expect(isCommandRegisteredForSurface('/nonexistent', 'telegram')).toBe(false);
  });

  it('broker-claim logic stays untouched by channel-local entries', () => {
    expect(isSharedSurfaceCommandType('/status', true)).toBe(true);
    expect(isSharedSurfaceCommandType('/ban', true)).toBe(false);
    expect(isSharedSurfaceCommandType('/ban', false)).toBe(false);
  });
});
