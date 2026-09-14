export type ProviderCapabilityName =
  | 'native_search'
  | 'native_code_execution'
  | 'native_vision'
  | 'native_audio'
  | 'native_media_generation'
  | 'native_file_search'
  | 'native_token_streaming'
  | 'native_browser'
  | 'native_connector';

export type ProviderExecutionMode = 'sandbox_snippet' | 'agent_pipeline';

/** Self-describing provider capability manifest. Discovery replaces family-name branching. */
export type ProviderCapabilityManifestPort = {
  adapterName: string;
  providerFamilies: readonly string[];
  aliases?: readonly string[];
  supports(capability: ProviderCapabilityName): boolean;
};

export type ProviderCapabilityEntryPort = {
  providerFamily: string;
  capability: ProviderCapabilityName;
  status: 'native_enabled' | 'zavorth_fallback' | 'unsupported';
  providerToolName: string | null;
  fallbackToolName: string | null;
};

/** Registry contract with explicit alias and fallback registration. No hardcoded families. */
export type ProviderCapabilityRegistryPort = {
  register(manifest: ProviderCapabilityManifestPort): void;
  registerAlias(alias: string, canonicalFamily: string): void;
  registerFallback(manifest: ProviderCapabilityManifestPort): void;
  resolveFamily(providerName: string): string;
};
