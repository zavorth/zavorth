/**
 * Voice dictation consent — the operator's grants, seen from the desktop.
 *
 * The runtime owns the consent: `VoiceConsentService` decides what a grant
 * means and `VoiceConsentFileStorage` keeps it. The desktop never keeps a
 * second copy of that truth — it asks the owner and shows the answer.
 *
 * The consent is **per capability**: capturing the microphone locally,
 * writing outside Zavorth and muting other applications are three distinct
 * grants, and a grant of one is never a grant of another. That is why the
 * desktop names a scope when it grants and never grants "everything".
 */

import type {
  VoiceConsentCapability,
  VoiceConsentReadiness,
  VoiceConsentStatus,
} from './IpcContracts.js';

/** The consent of the dictation, as the desktop uses it. */
export type VoiceDictationConsentService = {
  /** What the operator granted, capability by capability. */
  read: () => VoiceConsentReadiness;
  /** Grants one capability and answers with the truth that follows. */
  grant: (scope: string) => VoiceConsentReadiness;
};

/**
 * The runtime's consent owner, described in the desktop's own types.
 *
 * The Electron project does not compile the repository runtime, so the shape
 * it depends on is declared here and checked at the boundary.
 */
export type VoiceDictationConsentRuntime = {
  /** The capabilities the runtime knows. */
  scopes: readonly string[];
  service: {
    getStatus: (
      userId: string,
      scope: string,
    ) => { status: string; acceptedAt: string | null; revokedAt: string | null };
    accept: (request: { userId: string; scope: string }) => void;
  };
};

export type VoiceDictationConsentOptions = {
  /** The operator the grants belong to. */
  operator: string;
  /**
   * Where the grants live. It is a function because the root can change
   * under the desktop — a profile switch re-homes the runtime — and a grant
   * must never be written where the previous profile kept it.
   */
  resolveProjectRoot?: () => string | undefined;
  /**
   * Loads the runtime's consent owner. It exists so the desktop's own
   * behavior can be proven without the runtime; the default loads the real
   * one.
   */
  loadRuntime?: () => VoiceDictationConsentRuntime;
};

/**
 * Binds the desktop to the runtime's consent owner.
 *
 * The runtime is loaded on demand: a desktop that never asks about consent
 * never pays for it, and a runtime that cannot be reached surfaces when the
 * operator asks instead of at boot.
 */
export function createRuntimeVoiceDictationConsent(
  options: VoiceDictationConsentOptions,
): VoiceDictationConsentService {
  const loadRuntime = options.loadRuntime ?? loadRuntimeConsent(options);

  const read = (): VoiceConsentReadiness => {
    const runtime = loadRuntime();
    return {
      capabilities: runtime.scopes.map((scope): VoiceConsentCapability => {
        const record = runtime.service.getStatus(options.operator, scope);
        return {
          scope,
          status: toConsentStatus(record.status),
          updatedAt: record.acceptedAt || record.revokedAt,
        };
      }),
    };
  };

  return {
    read,
    grant: (scope: string): VoiceConsentReadiness => {
      const runtime = loadRuntime();
      if (!runtime.scopes.includes(scope)) {
        throw new Error(`Unknown voice consent scope: ${scope}`);
      }
      runtime.service.accept({ userId: options.operator, scope });
      return read();
    },
  };
}

/** Loads the real consent owner from the runtime. */
function loadRuntimeConsent(
  options: VoiceDictationConsentOptions,
): () => VoiceDictationConsentRuntime {
  return () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { VOICE_DICTATION_CONSENT_SCOPES } = require(
      '../../../../src/contracts/voice/VoiceDictationContract.js',
    ) as { VOICE_DICTATION_CONSENT_SCOPES: readonly string[] };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { VoiceConsentService } = require(
      '../../../../src/domain/channels/voice/VoiceConsentService.js',
    ) as {
      VoiceConsentService: new (storage: unknown) => VoiceDictationConsentRuntime['service'];
    };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createVoiceConsentFileStorage } = require(
      '../../../../src/domain/channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js',
    ) as { createVoiceConsentFileStorage: (projectRoot?: string) => unknown };

    const projectRoot = options.resolveProjectRoot?.();
    return {
      scopes: VOICE_DICTATION_CONSENT_SCOPES,
      service: new VoiceConsentService(createVoiceConsentFileStorage(projectRoot)),
    };
  };
}

const toConsentStatus = (status: string): VoiceConsentStatus => {
  if (status === 'accepted' || status === 'revoked') {
    return status;
  }
  return 'pending';
};
