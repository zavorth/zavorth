/** Shared shape of every adaptive-learning language lexicon file. */
export type RecallQueryAliasGroup = {
  readonly canonical: string;
  readonly aliases: readonly string[];
};

export type AdaptiveLanguageLexicon = {
  /** Sensitive user-state terms (Red Lane review). Unaccented forms match normalized text. */
  readonly sensitiveUserState: readonly string[];
  /** Action terms that signal a security-policy change attempt. Stems allowed (suffix matching applies). */
  readonly policyChangeActions: readonly string[];
  /** Protected targets that turn an action into a security-policy change. */
  readonly policyChangeTargets: readonly string[];
  /** Terms that signal a preference statement (safe to learn after review). */
  readonly preferenceSignals: readonly string[];
  /** Terms that signal a procedure or workflow statement. */
  readonly procedureSignals: readonly string[];
  /** Recall query expansion groups (canonical terms plus the aliases that map to them). */
  readonly recallAliases: readonly RecallQueryAliasGroup[];
  /** Prompt-injection indicator patterns, as regex sources compiled with the "iu" flags. */
  readonly promptInjection: readonly string[];
};
