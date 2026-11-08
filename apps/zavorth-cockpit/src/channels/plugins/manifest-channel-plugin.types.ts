import type { ZavorthConfig } from "../../config/types.zavorth.js";
import type { ChannelConfigSchema } from "./types.config.js";

type ManifestChannelAccount = {
  accountId: string;
  name?: string;
  config: Record<string, unknown>;
};

/** Metadata adapters expose account inspection without loading channel runtime contracts. */
export type ManifestChannelPlugin = {
  id: string;
  meta: {
    id: string;
    label: string;
    selectionLabel: string;
    detailLabel?: string;
    systemImage?: string;
    docsPath: string;
    blurb: string;
    preferOver?: readonly string[];
  };
  capabilities: { chatTypes: ["direct"] };
  commands?: {
    nativeCommandsAutoEnabled?: boolean;
    nativeSkillsAutoEnabled?: boolean;
  };
  configSchema?: ChannelConfigSchema;
  config: {
    listAccountIds: (cfg: ZavorthConfig) => string[];
    defaultAccountId: (cfg: ZavorthConfig) => string;
    resolveAccount: (cfg: ZavorthConfig, accountId?: string | null) => ManifestChannelAccount;
    isEnabled: (account: ManifestChannelAccount, cfg: ZavorthConfig) => boolean;
    isConfigured: (account: ManifestChannelAccount, cfg: ZavorthConfig) => boolean;
    hasConfiguredState: (params: { cfg: ZavorthConfig; env?: NodeJS.ProcessEnv }) => boolean;
  };
};
