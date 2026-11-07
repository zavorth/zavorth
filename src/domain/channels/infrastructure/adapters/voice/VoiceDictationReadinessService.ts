/**
 * Voice dictation readiness — one truth about what the dictation can do.
 *
 * Two doctors ask the same question: the unified doctor and `zavorth voice
 * doctor`. When each of them looks for the whisper binary, reads the consent
 * grants and counts the receipts on its own, the two answers drift and the
 * operator is left guessing which one is true.
 *
 * This read-model answers once, from the owners: the consent service says what
 * the operator granted, the preference service says which recognizer was
 * chosen, the local dictation says whether the local recognizer is really on
 * the disk, the receipt storage says how many proofs exist, and the paste
 * bridge says whether this platform can deliver a keystroke.
 *
 * Nothing here decides anything. It reads, and it tells the truth.
 */

import { config } from '../../../../../shared/config/index.js';
import {
  VOICE_DICTATION_CONSENT_SCOPES,
  type VoiceDictationConsentScope,
} from '../../../../../contracts/voice/VoiceDictationContract.js';
import type { VoiceConsentService } from '../../../voice/VoiceConsentService.js';
import { VoiceConsentService as VoiceConsentServiceImpl } from '../../../voice/VoiceConsentService.js';
import type { VoicePreferenceService } from '../../../voice/VoicePreferenceService.js';
import { getVoicePreferenceService } from '../../../voice/VoicePreferenceService.js';
import type { LocalVoiceDictation } from '../../../voice/LocalVoiceDictation.js';
import { LocalVoiceDictation as LocalVoiceDictationImpl } from '../../../voice/LocalVoiceDictation.js';
import { createVoiceConsentFileStorage } from './VoiceConsentFileStorage.js';
import {
  createVoiceDictationReceiptFileStorage,
  type VoiceDictationReceiptFileStorage,
} from './VoiceDictationReceiptFileStorage.js';
import { VoiceOsPasteBridge } from './host/VoiceOsPasteBridge.js';

/** What the operator granted, capability by capability. */
export type VoiceDictationCapabilityReadiness = {
  scope: VoiceDictationConsentScope;
  status: 'accepted' | 'pending' | 'revoked';
  updatedAt: string | null;
};

export type VoiceDictationRecognitionReadiness = {
  /** Whether a recognizer was chosen at all. */
  configured: boolean;
  /** Where the choice came from: the preference, the environment, or nothing. */
  source: 'preference' | 'env_explicit' | 'legacy_cascade' | null;
  providers: string[];
  model: string | null;
  language: string;
  /** Why no recognizer was chosen. */
  reason: string | null;
  /** The truth about the local recognizer on this machine. */
  local: {
    ready: boolean;
    binaryPath: string | null;
    modelPath: string;
    reason: string | null;
  };
};

export type VoiceDictationReadiness = {
  operator: string;
  capabilities: VoiceDictationCapabilityReadiness[];
  recognition: VoiceDictationRecognitionReadiness;
  receipts: {
    path: string;
    count: number;
  };
  paste: {
    supported: boolean;
    strategy: string;
  };
};

export type VoiceDictationReadinessOptions = {
  projectRoot?: string;
  /** The operator whose grants are read. */
  operator?: string;
  consent?: Pick<VoiceConsentService, 'getStatus'>;
  preferences?: Pick<VoicePreferenceService, 'resolveStt'>;
  local?: Pick<LocalVoiceDictation, 'probeLocalReadiness'>;
  receipts?: VoiceDictationReceiptFileStorage;
  paste?: Pick<VoiceOsPasteBridge, 'isSupported' | 'describe'>;
};

export class VoiceDictationReadinessService {
  private readonly projectRoot: string;
  private readonly operator: string;
  private readonly consent: Pick<VoiceConsentService, 'getStatus'>;
  private readonly preferences: Pick<VoicePreferenceService, 'resolveStt'>;
  private readonly local: Pick<LocalVoiceDictation, 'probeLocalReadiness'>;
  private readonly receipts: VoiceDictationReceiptFileStorage;
  private readonly paste: Pick<VoiceOsPasteBridge, 'isSupported' | 'describe'>;

  constructor(options: VoiceDictationReadinessOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot || process.cwd();
    this.operator = options.operator || 'cli-operator';
    this.consent =
      options.consent ?? new VoiceConsentServiceImpl(createVoiceConsentFileStorage(this.projectRoot));
    this.preferences = options.preferences ?? getVoicePreferenceService();
    this.local = options.local ?? new LocalVoiceDictationImpl();
    this.receipts = options.receipts ?? createVoiceDictationReceiptFileStorage(this.projectRoot);
    this.paste = options.paste ?? new VoiceOsPasteBridge();
  }

  /** Reads the truth about the dictation on this machine, right now. */
  public read(): VoiceDictationReadiness {
    const resolved = this.preferences.resolveStt();
    const local = this.local.probeLocalReadiness();

    return {
      operator: this.operator,
      capabilities: VOICE_DICTATION_CONSENT_SCOPES.map((scope) => {
        const status = this.consent.getStatus(this.operator, scope);
        return {
          scope,
          status: status.status,
          updatedAt: status.acceptedAt || status.revokedAt,
        };
      }),
      recognition: {
        configured: resolved.ok,
        source: resolved.ok ? resolved.source : null,
        providers: resolved.ok ? [...resolved.providers] : [],
        model: resolved.ok ? resolved.model : null,
        language: resolved.ok ? resolved.language : 'auto',
        reason: resolved.ok ? null : resolved.message,
        local,
      },
      receipts: {
        path: this.receipts.getFilePath(),
        count: this.receipts.count(),
      },
      paste: {
        supported: this.paste.isSupported(),
        strategy: this.paste.describe(),
      },
    };
  }
}
