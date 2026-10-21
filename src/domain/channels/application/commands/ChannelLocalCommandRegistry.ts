/**
 * ChannelLocalCommandRegistry (P8/S2 residual closure) — the central,
 * channel-agnostic registry of channel-local slash commands.
 *
 * Inversion of the old coupling: the shared command contract used to import a
 * specific channel's binding tables to classify commands (the residue
 * documented in the P8/S2 end-state gate). Now each plugin REGISTERS its own
 * channel-local commands here (plugin → center direction, the only allowed
 * one), and the contract reads the aggregate lazily.
 *
 * Semantics preserved exactly: a command that already exists in the shared
 * contract keeps its shared entry (dedup happens at merge time); channel-local
 * entries execute on their owning surface only, but stay visible to the whole
 * agent for catalogs and discovery.
 */

export interface ChannelLocalCommandBinding {
  command: string;
  description: string;
}

export interface ChannelLocalCommandRegistration {
  /** The owning surface (channel id), e.g. 'telegram'. */
  surface: string;
  /** Private-chat slash bindings. */
  privateBindings?: readonly ChannelLocalCommandBinding[];
  /** Group-admin slash bindings. */
  groupAdminBindings?: readonly ChannelLocalCommandBinding[];
  /** Bare command names (fun/utility commands without descriptions). */
  bareCommands?: readonly string[];
  /** Fallback description for bare commands. */
  bareCommandDescription?: string;
}

interface StoredChannelLocalCommand {
  command: string;
  description: string;
  surface: string;
}

const registrations: StoredChannelLocalCommand[] = [];

function normalize(command: string): string {
  return String(command || '').trim().toLowerCase();
}

/** Register a surface's channel-local commands. Idempotent per (command, surface). */
export function registerChannelLocalCommands(registration: ChannelLocalCommandRegistration): number {
  const surface = String(registration.surface || '').trim().toLowerCase();
  if (!surface) {
    throw new Error('registerChannelLocalCommands requires a surface id');
  }
  // Dedup is case-insensitive; the ORIGINAL command text is preserved so the
  // contract renders exactly what the channel declares.
  const seen = new Set(registrations.map((entry) => `${normalize(entry.command)}@${entry.surface}`));
  let added = 0;
  const add = (command: string, description: string): void => {
    const trimmed = String(command || '').trim();
    const normalized = normalize(trimmed);
    if (!normalized) return;
    const key = `${normalized}@${surface}`;
    if (seen.has(key)) return;
    seen.add(key);
    registrations.push({ command: trimmed, description, surface });
    added += 1;
  };
  for (const binding of registration.privateBindings ?? []) add(binding.command, binding.description);
  for (const binding of registration.groupAdminBindings ?? []) add(binding.command, binding.description);
  for (const command of registration.bareCommands ?? []) {
    add(command, registration.bareCommandDescription ?? `${surface} command`);
  }
  return added;
}

/** Snapshot of every registered channel-local command (deterministic order). */
export function listChannelLocalCommands(): readonly StoredChannelLocalCommand[] {
  return registrations.map((entry) => ({ ...entry }));
}

export function resetChannelLocalCommandRegistryForTests(): void {
  registrations.length = 0;
}
