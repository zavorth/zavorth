/**
 * Voice hotkey file storage — the operator's shortcuts, in the runtime data.
 *
 * The overrides live beside the consent grants, under the runtime data of the
 * machine: they are local, they are readable by the operator and they survive
 * the process. A shortcut that is forgotten when the runtime exits is not a
 * shortcut.
 *
 * The file is written through a temporary name and renamed, so a process that
 * dies mid-write never leaves a half-written configuration behind. The read is
 * tolerant: a missing file, an unreadable path or a corrupt JSON reads as no
 * overrides — a broken settings file must never cost the operator the
 * shortcut.
 */

import fs from 'node:fs';
import path from 'node:path';

import { config } from '../../../../../shared/config/index.js';
import {
  sanitizeVoiceHotkeyOverrides,
  type VoiceHotkeyOverrides,
} from '../../../../../contracts/voice/VoiceHotkeyContract.js';
import type { VoiceHotkeyStorage } from '../../../voice/VoiceHotkeyService.js';

export const VOICE_HOTKEY_STORAGE_VERSION = 'voice-hotkey/v1' as const;

export class VoiceHotkeyFileStorage implements VoiceHotkeyStorage {
  constructor(private readonly filePath: string) {}

  public getFilePath(): string {
    return this.filePath;
  }

  public load(): VoiceHotkeyOverrides {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return sanitizeVoiceHotkeyOverrides(readOverrides(JSON.parse(raw)));
    } catch {
      return {};
    }
  }

  public save(overrides: VoiceHotkeyOverrides): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const payload = `${JSON.stringify(
      {
        version: VOICE_HOTKEY_STORAGE_VERSION,
        overrides: sanitizeVoiceHotkeyOverrides(overrides),
      },
      null,
      2,
    )}\n`;
    const temporaryPath = `${this.filePath}.tmp`;
    fs.writeFileSync(temporaryPath, payload, 'utf8');
    fs.renameSync(temporaryPath, this.filePath);
  }
}

/**
 * Reads the overrides out of the persisted envelope.
 *
 * The envelope is `{ version, overrides }`, and the overrides live under
 * their own key — a file that carries anything else is not a hotkey file.
 */
function readOverrides(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const overrides = (raw as { overrides?: unknown }).overrides;
  return overrides ?? {};
}

/** The storage of the shortcuts, in the runtime data of the machine. */
export function createVoiceHotkeyFileStorage(projectRoot?: string): VoiceHotkeyFileStorage {
  const root = path.resolve(projectRoot || config.projectRoot || process.cwd());
  return new VoiceHotkeyFileStorage(path.join(root, 'data', 'runtime', 'voice', 'hotkeys.json'));
}
