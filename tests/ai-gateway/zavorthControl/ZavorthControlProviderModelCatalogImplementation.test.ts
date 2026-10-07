import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';


describe('ZavorthControl Provider & Model Catalog Implementation', () => {
  it('exposes a read-only provider model catalog route, scripts, and zavorthControl panel', () => {
    const routeSource = [
      readFileSync(
        resolve(__dirname, '../../../src/domain/surface/presentation/web-app/WebAppRuntimeStateRouteService.ts'),
        'utf8',
      ),
      readFileSync(
        resolve(__dirname, '../../../src/domain/surface/presentation/web-app/WebAppRuntimeHealthRouteService.ts'),
        'utf8',
      ),
    ].join('\n');
    const pagesSource = [
      readFileSync(resolve(__dirname, '../../../apps/zavorth-control-vite-shell/src/pages.ts'), 'utf8'),
      readFileSync(resolve(__dirname, '../../../apps/zavorth-control-vite-shell/src/app.ts'), 'utf8'),
    ].join('\n');
    const runtimeBridgeSource = [
      readFileSync(resolve(__dirname, '../../../apps/zavorth-control-vite-shell/src/runtime-refresh.ts'), 'utf8'),
      readFileSync(resolve(__dirname, '../../../apps/zavorth-control-vite-shell/src/runtime-provider-panels.ts'), 'utf8'),
    ].join('\n');
    const packageJson = JSON.parse(readFileSync(resolve(__dirname, '../../../package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };

    expect(routeSource).toContain("pathname === '/api/providers/model-catalog'");
    expect(routeSource).toContain('buildProviderModelCatalogProjection');
    expect(routeSource).toContain('provider_model_catalog_live_probe_requires_explicit_operator_cli_or_approved_api');
    expect(pagesSource).toContain('Provider catalog');
    expect(pagesSource).toContain('data-provider-model-catalog-summary');
    expect(pagesSource).toContain('data-provider-model-catalog-list');
    expect(runtimeBridgeSource).toContain('/api/providers/model-catalog');
    expect(runtimeBridgeSource).toContain('updateProviderModelCatalog');
    expect(runtimeBridgeSource).toContain('state.providerModelCatalog');
    expect(packageJson.scripts['zavorth:provider-model-catalog']).toContain('zavorth-provider-model-catalog.ts');
    expect(packageJson.scripts['zavorth:provider-model-catalog:check']).toContain('zavorth-provider-model-catalog-check.mjs');
    expect(packageJson.scripts['qa:zavorth-provider-model-catalog']).toContain('zavorth-provider-model-catalog-check.mjs');
  });
});
