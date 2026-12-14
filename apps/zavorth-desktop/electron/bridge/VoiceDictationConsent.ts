/**
 * Voice dictation consent — the operator's grants, seen from the desktop.
 *
 * The runtime owns the consent: its service decides what a grant means
 * and its file storage keeps it. The desktop never keeps a second copy
 * of that truth — it asks the owner and shows the answer. The consent is
 * per capability: capturing the microphone locally, writing outside
 * Zavorth and muting other applications are three distinct grants, and a
 * grant of one is never a grant of another.
 *
 * The runtime modules are loaded with a runtime `require` on literal
 * paths, exactly like the legacy desktop: esbuild resolves them at build
 * time and ships the code inside the application. The loader is
 * injectable so the adapter is provable without the runtime.
 */

export type VoiceDictationConsentStatus = 'pending' | 'accepted' | 'revoked';

// Ambient local `require` for the literal runtime loads below: the
// bundler banner provides the real one at runtime, and esbuild statically
// resolves these literal paths into the bundle (the legacy pattern).
declare const require: (id: string) => unknown;

/** One capability and what the operator granted for it. */
export interface VoiceDictationConsentCapability {
  readonly scope: string;
  readonly status: VoiceDictationConsentStatus;
  readonly updatedAt: string | null;
}

/** What the operator granted, capability by capability. */
export interface VoiceDictationConsentReadiness {
  readonly capabilities: readonly VoiceDictationConsentCapability[];
}

/** The consent of the dictation, as the desktop uses it. */
export interface VoiceDictationConsentService {
  /** What the operator granted, capability by capability. */
  read: () => VoiceDictationConsentReadiness;
  /** Grants one capability and answers with the truth that follows. */
  grant: (scope: string) => VoiceDictationConsentReadiness;
}

/** The runtime's consent owner, described in the desktop's own types. */
export interface VoiceDictationConsentRuntime {
  /** The capabilities the runtime knows. */
  readonly scopes: readonly string[];
  readonly service: {
    getStatus: (
      userId: string,
      scope: string,
    ) => { status: string; acceptedAt: string | null; revokedAt: string | null };
    accept: (request: { userId: string; scope: string }) => void;
  };
}

export interface VoiceDictationConsentOptions {
  /** The operator the grants belong to. */
  readonly operator: string;
  /**
   * Where the grants live. A function because the root can change under
   * the desktop — a profile switch re-homes the runtime — and a grant
   * must never be written where the previous profile kept it.
   */
  readonly resolveProjectRoot?: () => string | undefined;
  /**
   * Loads the runtime's consent owner. Exists so the desktop's behavior
   * can be proven without the runtime; the default loads the real one.
   */
  readonly loadRuntime?: () => VoiceDictationConsentRuntime;
}

/**
 * Binds the desktop to the runtime's consent owner. The runtime is loaded
 * on demand: a desktop that never asks about consent never pays for it,
 * and a runtime that cannot be reached surfaces when the operator asks
 * instead of at boot.
 */
export function createRuntimeVoiceDictationConsent(
  options: VoiceDictationConsentOptions,
): VoiceDictationConsentService {
  const loadRuntime = options.loadRuntime ?? loadRuntimeConsent(options);

  const read = (): VoiceDictationConsentReadiness => {
    const runtime = loadRuntime();
    return {
      capabilities: runtime.scopes.map((scope) => {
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
    grant: (scope: string): VoiceDictationConsentReadiness => {
      const runtime = loadRuntime();
      if (!runtime.scopes.includes(scope)) {
        throw new Error(`Unknown voice consent scope: ${scope}`);
      }
      runtime.service.accept({ userId: options.operator, scope });
      return read();
    },
  };
}

/** Loads the real consent owner from the repository runtime. */
function loadRuntimeConsent(options: VoiceDictationConsentOptions): () => VoiceDictationConsentRuntime {
  return () => {
    const { VOICE_DICTATION_CONSENT_SCOPES } = require(
      '../../../../src/contracts/voice/VoiceDictationContract.js',
    ) as { VOICE_DICTATION_CONSENT_SCOPES: readonly string[] };
    const { VoiceConsentService } = require(
      '../../../../src/domain/channels/voice/VoiceConsentService.js',
    ) as {
      VoiceConsentService: new (storage: unknown) => VoiceDictationConsentRuntime['service'];
    };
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

const toConsentStatus = (status: string): VoiceDictationConsentStatus => {
  if (status === 'accepted' || status === 'revoked') {
    return status;
  }
  return 'pending';
};
