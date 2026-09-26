export interface DiscoveredCatalogModel {
  provider: string;
  model: string;
  family: string;
  tier: 'fast' | 'balanced' | 'strong';
  aliases: string[];
}

export interface IProviderModelDiscoveryAdapter {
  readonly providerId: string;
  readonly aliases?: readonly string[];
  hasCredentials(): boolean;
  discoverModels(): Promise<DiscoveredCatalogModel[]>;
}
