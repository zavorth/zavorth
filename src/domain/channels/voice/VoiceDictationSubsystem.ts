/**
 * Voice dictation subsystem — the voice island, as a `system_config` subsystem.
 *
 * The voice is not a new tool: it is a **subsystem** of the meta-tool that
 * already exists. `system_config` reads a subsystem's state, proposes a
 * change, and applies it under the approval harness — the voice answers the
 * same way the container engine answers, because it is the same kind of
 * thing: a part of the machine the operator configures by talking to it.
 *
 * This is **not** a slash command. Nothing here is typed by the operator as
 * `/voice`; the turn arrives as plain language, the chat-first bridge decides
 * that it names this subsystem, and the governance of the change is the
 * governance the rest of the configuration already has.
 *
 * The subsystem owns no truth of its own: the consent owner says what the
 * operator granted, the read-model says what the machine can hear, and the
 * hotkey owner says what the operator chose. The subsystem only decides which
 * of those answers a change is allowed to touch.
 */

import {
  VOICE_DICTATION_CONSENT_SCOPES,
  type VoiceDictationConsentScope,
  type VoiceDictationReadiness,
} from '../../../contracts/voice/VoiceDictationContract.js';
import {
  VOICE_ISLAND_HOTKEY_REGISTRY,
  isValidVoiceAccelerator,
  isVoiceIslandHotkeyAction,
  type VoiceHotkeySetError,
  type VoiceHotkeySetResult,
  type VoiceHotkeyState,
} from '../../../contracts/voice/VoiceHotkeyContract.js';
import type {
  SelfConfigDescription,
  SelfConfigSensitivity,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { ConsentRecord, ConsentRequest } from './VoiceConsentService.js';

/** The read-model of the dictation: what the machine can hear, and who granted what. */
export type VoiceDictationReadinessPort = {
  read: () => VoiceDictationReadiness;
};

/** The consent owner the subsystem grants through. */
export type VoiceDictationConsentPort = {
  getStatus: (userId: string, scope: string) => ConsentRecord;
  accept: (request: ConsentRequest) => ConsentRecord;
};

/** The shortcut owner the subsystem reads and writes. */
export type VoiceDictationHotkeyPort = {
  getState: () => VoiceHotkeyState;
  check: (action: string, combo: string) => VoiceHotkeySetError | null;
  set: (action: string, combo: string) => VoiceHotkeySetResult;
};

export type VoiceDictationSubsystemOptions = {
  /** The read-model of the dictation. */
  readiness: VoiceDictationReadinessPort;
  /** The consent owner. */
  consent: VoiceDictationConsentPort;
  /** The shortcut owner. */
  hotkeys: VoiceDictationHotkeyPort;
};

/** The changes this subsystem understands. */
const VOICE_DICTATION_ACTIONS = ['set_hotkey', 'grant_consent'] as const;

/** The island actions a shortcut can be bound to. */
const VOICE_DICTATION_HOTKEY_ACTIONS = Object.keys(
  VOICE_ISLAND_HOTKEY_REGISTRY,
) as readonly string[];

export class VoiceDictationSubsystem implements SelfConfigSubsystem {
  public readonly id = 'voice-dictation';

  /**
   * The voice is sensitive: a shortcut that hijacks a chord and a grant that
   * opens the microphone are both changes the operator must see before they
   * happen.
   */
  public readonly sensitivity: SelfConfigSensitivity = 'sensitive';

  constructor(private readonly options: VoiceDictationSubsystemOptions) {}

  /**
   * What the voice is, right now.
   *
   * The state carries the two facts the operator asks for — what the dictation
   * can do here, and which shortcut opens it — because they are read together:
   * a voice that is ready but unreachable is not a voice that works.
   */
  public describe(): SelfConfigDescription {
    return {
      summary:
        'Voice dictation of the desktop island: what this machine can hear, what the operator granted, and the global shortcut that opens the capture.',
      state: {
        status: this.options.readiness.read(),
        hotkey: this.options.hotkeys.getState(),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: [...VOICE_DICTATION_ACTIONS],
            description:
              'set_hotkey = change the global shortcut that opens the dictation (requires hotkeyAction and combo); ' +
              'grant_consent = authorize one voice capability (requires scope).',
          },
          hotkeyAction: {
            type: 'string',
            enum: [...VOICE_DICTATION_HOTKEY_ACTIONS],
            description:
              'The island action whose shortcut changes (required when action=set_hotkey).',
          },
          combo: {
            type: 'string',
            description:
              'The accelerator the operator wants, for example "CommandOrControl+Shift+D" (required when action=set_hotkey).',
          },
          scope: {
            type: 'string',
            enum: [...VOICE_DICTATION_CONSENT_SCOPES],
            description:
              'The voice capability to authorize (required when action=grant_consent).',
          },
        },
        additionalProperties: false,
      },
    };
  }

  /**
   * Whether a change is allowed.
   *
   * The refusal is explicit and complete, so the operator learns **why**
   * nothing happened instead of being asked to try again.
   */
  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;

    if (action === 'set_hotkey') {
      const errors: string[] = [];
      const hotkeyAction = change.hotkeyAction;

      if (
        typeof hotkeyAction !== 'string' ||
        !isVoiceIslandHotkeyAction(hotkeyAction)
      ) {
        errors.push(`hotkeyAction must be one of: ${VOICE_DICTATION_HOTKEY_ACTIONS.join(', ')}`);
      }

      const combo = change.combo;
      if (typeof combo !== 'string' || !isValidVoiceAccelerator(combo)) {
        errors.push('combo must be a valid accelerator (one or more modifiers and a key)');
      }

      if (errors.length === 0) {
        const refusal = this.options.hotkeys.check(hotkeyAction as string, combo as string);
        if (refusal === 'conflict') {
          errors.push(`combo is already bound to another island action`);
        }
      }

      return errors.length > 0 ? { ok: false, errors } : { ok: true };
    }

    if (action === 'grant_consent') {
      const scope = change.scope;
      if (
        typeof scope !== 'string' ||
        !VOICE_DICTATION_CONSENT_SCOPES.includes(scope as VoiceDictationConsentScope)
      ) {
        return {
          ok: false,
          errors: [`scope must be one of: ${VOICE_DICTATION_CONSENT_SCOPES.join(', ')}`],
        };
      }
      return { ok: true };
    }

    return {
      ok: false,
      errors: [`action must be one of: ${VOICE_DICTATION_ACTIONS.join(', ')}`],
    };
  }

  /**
   * Applies a validated change.
   *
   * Every change here is a single atomic write — the shortcut file and the
   * consent file are both written through a temporary name and renamed — so
   * there is nothing to roll back when the write fails.
   */
  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const action = String(change.action);

    if (action === 'set_hotkey') {
      return this.applyHotkey(String(change.hotkeyAction), String(change.combo));
    }

    if (action === 'grant_consent') {
      return this.applyConsent(String(change.scope));
    }

    throw new Error(`Unknown action: ${action}`);
  }

  /** Changes the shortcut the operator reaches the dictation with. */
  private applyHotkey(hotkeyAction: string, combo: string): Record<string, unknown> {
    const result = this.options.hotkeys.set(hotkeyAction, combo);

    if (result.ok === false) {
      return {
        status: 'rejected',
        subsystemId: this.id,
        action: result.action,
        error: result.error,
        taken: result.taken,
        message: `The shortcut was not changed: ${describeHotkeyRefusal(result.error)}.`,
      };
    }

    return {
      status: 'success',
      subsystemId: this.id,
      action: result.action,
      combo: result.combo,
      effective: result.effective,
      message: `The shortcut of "${result.action}" is now "${result.combo}".`,
    };
  }

  /** Authorizes one voice capability for the operator of the island. */
  private applyConsent(scope: string): Record<string, unknown> {
    const operator = this.options.readiness.read().operator;
    const record = this.options.consent.accept({ userId: operator, scope });

    return {
      status: 'success',
      subsystemId: this.id,
      operator,
      scope,
      consent: record.status,
      updatedAt: record.acceptedAt,
      message: `The capability "${scope}" is granted to "${operator}".`,
    };
  }
}

/** The sentence that explains a refused shortcut. */
function describeHotkeyRefusal(error: VoiceHotkeySetError): string {
  if (error === 'unknown_action') {
    return 'there is no such island action';
  }
  if (error === 'invalid_accelerator') {
    return 'the combination is not a valid accelerator';
  }
  return 'the combination is already bound to another island action';
}
