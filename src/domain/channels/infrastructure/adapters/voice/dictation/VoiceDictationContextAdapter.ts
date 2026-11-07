/**
 * Voice dictation context adapter — the port of the dictation core bound to
 * the scope of the runtime and to the configuration of the project.
 *
 * Two facts, each one owned elsewhere: the memory plane owns the scope of
 * the operation, and the configuration of the project owns the words that
 * project knows. The adapter only joins them, so the vocabulary of one
 * project can never reach the transcription of another.
 */

import type {
  VoiceDictationContextPort,
  VoiceDictationProjectContext,
  VoiceDictationVocabularyEntry,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';
import type { MemoryScope } from '../../../../../../domain/memory/domain/scope/MemoryScope.js';
import { loadVoiceYaml, type VoiceYamlSection } from '../../../../../../shared/config/voiceGate.js';

/** The facts of the scope the dictation belongs to, asked from the memory plane. */
export type VoiceDictationScopeReader = {
  scope: () => Promise<MemoryScope>;
  scopeIdOf: (scope: MemoryScope) => string;
};

export type VoiceDictationContextAdapterOptions = {
  scopes: VoiceDictationScopeReader;
  /** Reads the voice section of a project; defaults to the shared configuration owner. */
  loadProjectVoice?: (projectRoot: string) => VoiceYamlSection;
};

export class VoiceDictationContextAdapter implements VoiceDictationContextPort {
  private readonly scopes: VoiceDictationScopeReader;
  private readonly loadProjectVoice: (projectRoot: string) => VoiceYamlSection;

  constructor(options: VoiceDictationContextAdapterOptions) {
    this.scopes = options.scopes;
    this.loadProjectVoice = options.loadProjectVoice ?? loadVoiceYaml;
  }

  /**
   * The project the dictation belongs to, with the words it should know.
   *
   * A scope that cannot be resolved is not a reason to refuse the dictation:
   * the operator is speaking, and a transcript without vocabulary is worth
   * more than no transcript at all. The receipt records the absence of a
   * scope, which is the honest truth about where the text came from.
   */
  public async load(): Promise<VoiceDictationProjectContext | null> {
    try {
      const scope = await this.scopes.scope();
      return {
        scopeId: this.scopes.scopeIdOf(scope),
        vocabulary: scope.rootPath ? this.vocabularyOf(scope.rootPath) : [],
      };
    } catch {
      return null;
    }
  }

  /**
   * The vocabulary of the project, read from the configuration that belongs
   * to it. A configuration that cannot be read costs the dictation its
   * vocabulary, never the dictation itself.
   */
  private vocabularyOf(projectRoot: string): VoiceDictationVocabularyEntry[] {
    try {
      const section = this.loadProjectVoice(projectRoot);
      return (section.vocabulary ?? []).map((entry) => ({ term: entry.term, kind: entry.kind }));
    } catch {
      return [];
    }
  }
}
