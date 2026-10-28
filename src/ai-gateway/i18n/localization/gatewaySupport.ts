/**
 * Gateway Support stub — development only.
 * The real implementation lives in src/i18n/localization/gatewaySupport.ts
 */

export interface GatewayCatalogSection {
  readonly common: Record<string, string>;
  readonly app: Record<string, string>;
  readonly chat: Record<string, string>;
  readonly channel: Record<string, string>;
  readonly provider: Record<string, string>;
  readonly mnemos: Record<string, string>;
  readonly kanban: Record<string, string>;
  readonly autoRepair: Record<string, string>;
  readonly codeGraph: Record<string, string>;
  readonly diffReview: Record<string, string>;
  readonly approval: Record<string, string>;
  readonly settings: Record<string, string>;
  readonly connection: Record<string, string>;
  readonly bot: Record<string, string>;
  readonly commands: Record<string, string>;
}

let cachedMessages: GatewayCatalogSection | null = null;

export async function getGatewayMessages(): Promise<GatewayCatalogSection> {
  if (cachedMessages) return cachedMessages;
  cachedMessages = {
    common: {},
    app: {},
    chat: {},
    channel: {},
    provider: {},
    mnemos: {},
    kanban: {},
    autoRepair: {},
    codeGraph: {},
    diffReview: {},
    approval: {},
    settings: {},
    connection: {},
    bot: {},
    commands: {},
  };
  return cachedMessages;
}

export function createGatewayAwareLocalizationService(): unknown {
  return {};
}