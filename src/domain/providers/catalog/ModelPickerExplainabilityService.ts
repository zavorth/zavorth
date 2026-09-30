import type {
  AccessRouteCatalogEntry,
  ModelFamilyCatalogEntry,
  ProviderCatalogSource,
} from './ProviderCatalogContracts.js';

export type ModelPickerExplainabilityRouteInput = {
  route: AccessRouteCatalogEntry;
  modelCount: number;
};

export class ModelPickerExplainabilityService {
  public describeCatalogSource(source: ProviderCatalogSource): string {
    switch (source) {
      case 'live_api':
        return 'List sourced from live provider discovery.';
      case 'local_catalog':
        return 'List sourced from the runtime local catalog.';
      case 'fallback_catalog':
      case 'fallback':
        return 'List sourced from a curated fallback because live discovery is unavailable.';
      case 'custom_model':
        return 'List sourced from operator-defined custom models.';
      case 'imported_model':
        return 'List sourced from imported models.';
      case 'provider_catalog':
      case 'static':
      case 'runtime_config':
      case 'operator':
      default:
        return 'List sourced from the provider canonical catalog.';
    }
  }

  public describeRoute(input: ModelPickerExplainabilityRouteInput): string[] {
    const { route, modelCount } = input;
    const readiness = route.ready ? 'route ready'
      : route.issue || route.readinessCode || route.readiness;
    return [
      `${route.label}: ${readiness}.`,
      this.describeCatalogSource(route.catalogSource),
      modelCount > 0
        ? `${modelCount} model(s) available for this route.`
        : 'No models enumerated; the runtime may accept a manual model or passthrough.',
    ];
  }

  public describeFamily(family: ModelFamilyCatalogEntry, routes: AccessRouteCatalogEntry[]): string[] {
    const readyRoutes = routes.filter((route) => route.ready);
    const sources = Array.from(new Set(routes.map((route) => route.catalogSource)));
    return [
      readyRoutes.length > 0
        ? `${family.label} has ${readyRoutes.length} ready route(s).`
        : `${family.label} still needs configuration or a probe before automatic selection.`,
      ...sources.map((source) => this.describeCatalogSource(source)),
    ];
  }
}
