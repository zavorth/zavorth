import path from 'node:path';
import { BaseTool } from './BaseTool.js';
import { PluginSdkRegistry } from '../domain/ecosystem/plugin-sdk/registry.js';
import { PackageManifestAdapterService } from '../../../domain/ecosystem/package-manifests/PackageManifestAdapterService.js';
import { PackageSettingsService } from '../../../domain/ecosystem/package-manifests/PackageSettingsService.js';
import { PackageCatalogSearchService } from '../../../domain/ecosystem/package-manifests/PackageCatalogSearchService.js';
import { ZavorthPackageManifestValidator } from '../../../contracts/package/ZavorthPackageManifestValidator.js';
import { PluginScaffoldService } from '../../../services/PluginScaffoldService.js';
import { loadDiskProviderPlugins } from '../../../providers/plugins/PluginLoader.js';

export const PACKAGE_MANAGE_ACTIONS = [
  'list',
  'search',
  'inspect',
  'configure',
  'uninstall',
  'verify',
  'create',
  'install',
] as const;

export type PackageManageAction = (typeof PACKAGE_MANAGE_ACTIONS)[number];

export interface ZavorthPackageManagementToolDeps {
  registry?: PluginSdkRegistry;
  settings?: PackageSettingsService;
  scaffold?: PluginScaffoldService;
  catalogSearch?: Pick<PackageCatalogSearchService, 'search'>;
}

/**
 * Package management tool.
 *
 * The agent operates the extension ecosystem through one meta-tool:
 * installed packages are listed and inspected through the UPC lens,
 * settings are configured conversationally (secrets reach the vault), and
 * the registration hot-reloads with the resolved values. Mutations follow
 * the same confirmation rules as the CLI: unload requires explicit
 * confirmation.
 */
export class ZavorthPackageManagementTool extends BaseTool {
  public readonly name = 'package_manage';
  public readonly description =
    'Manage Zavorth packages: list installed packages, search the unified catalog (capabilities, skills, providers and channels), inspect one through the universal manifest, configure settings conversationally (secrets go to the vault and the package hot-reloads), verify the manifest, scaffold a new package, install provider packages from a directory, or uninstall with explicit confirmation.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: { type: 'string', description: 'One of: list, search, inspect, configure, uninstall, verify, create, install' },
      id: { type: 'string', description: 'Package id (required for inspect, configure, uninstall, verify)' },
      query: { type: 'string', description: 'Catalog search text (required for search)' },
      values: { type: 'object', description: 'Setting values for the configure action (key/value pairs)' },
      confirmed: { type: 'boolean', description: 'Explicit operator confirmation for uninstall' },
      root: { type: 'string', description: 'Workspace root for the create action' },
      dir: { type: 'string', description: 'Directory to install provider packages from' },
    },
    required: ['action'],
  };

  private readonly registry: PluginSdkRegistry;
  private readonly settings: PackageSettingsService;
  private readonly scaffold: PluginScaffoldService;
  private readonly catalogSearch: Pick<PackageCatalogSearchService, 'search'>;

  constructor(deps: ZavorthPackageManagementToolDeps = {}) {
    super();
    this.registry = deps.registry ?? PluginSdkRegistry.getInstance();
    this.settings = deps.settings ?? PackageSettingsService.getDefault();
    this.scaffold = deps.scaffold ?? new PluginScaffoldService();
    this.catalogSearch = deps.catalogSearch ?? new PackageCatalogSearchService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? '');
    if (!(PACKAGE_MANAGE_ACTIONS as readonly string[]).includes(action)) {
      return JSON.stringify({ error: `Unknown action "${action}". Use one of: ${PACKAGE_MANAGE_ACTIONS.join(', ')}.` });
    }
    const id = typeof args.id === 'string' ? args.id.trim() : '';
    if (action !== 'list' && action !== 'search' && action !== 'create' && action !== 'install' && !id) {
      return JSON.stringify({ error: `Action "${action}" requires a package id.` });
    }

    switch (action) {
      case 'list':
        return this.listPackages();
      case 'search':
        return this.searchPackages(args.query);
      case 'inspect':
        return this.inspectPackage(id);
      case 'configure':
        return this.configurePackage(id, args.values);
      case 'uninstall':
        return this.uninstallPackage(id, args.confirmed === true);
      case 'verify':
        return this.verifyPackage(id);
      case 'create':
        return this.createPackage(id, args.root);
      case 'install':
        return this.installProviderPackages(args.dir);
      default:
        return JSON.stringify({ error: `Unknown action "${action}".` });
    }
  }

  private listPackages(): string {
    const packages = this.registry.listPlugins().map((record) => ({
      id: record.id,
      version: record.plugin.manifest.version,
      status: record.status,
      tools: Array.from(record.registeredTools.keys()),
      loadedAt: record.loadedAt,
    }));
    return JSON.stringify({ count: packages.length, packages });
  }

  private searchPackages(rawQuery: unknown): string {
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (!query) {
      return JSON.stringify({ error: 'The search action requires a query.' });
    }
    return JSON.stringify(this.catalogSearch.search(query));
  }

  private inspectPackage(id: string): string {
    const record = this.registry.getPlugin(id);
    if (!record) {
      return JSON.stringify({ error: `Package "${id}" is not installed.` });
    }
    const upc = PackageManifestAdapterService.fromPluginManifest(record.plugin.manifest);
    return JSON.stringify({
      id: record.id,
      status: record.status,
      loadedAt: record.loadedAt,
      error: record.error ?? null,
      tools: Array.from(record.registeredTools.keys()),
      manifest: upc,
    });
  }

  private async configurePackage(id: string, rawValues: unknown): Promise<string> {
    const record = this.registry.getPlugin(id);
    if (!record) {
      return JSON.stringify({ error: `Package "${id}" is not installed.` });
    }
    if (!rawValues || typeof rawValues !== 'object' || Array.isArray(rawValues)) {
      return JSON.stringify({ error: 'The configure action requires a values object.' });
    }

    const upc = PackageManifestAdapterService.fromPluginManifest(record.plugin.manifest);
    try {
      const stored = await this.settings.applySettingsValues(upc, rawValues as Record<string, unknown>);
      const resolved = await this.settings.resolveSettings(id);
      await this.registry.registerAndInitialize(record.plugin, resolved);
      return JSON.stringify({ configured: id, stored, reloaded: true });
    } catch (err: unknown) {
      return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
    }
  }

  private async uninstallPackage(id: string, confirmed: boolean): Promise<string> {
    const uninstalled = await this.registry.unload(id, { confirmed });
    if (!uninstalled) {
      return JSON.stringify({
        uninstalled: false,
        error: confirmed
          ? `Package "${id}" is not installed.`
          : 'Uninstall requires explicit operator confirmation (confirmed=true).',
      });
    }
    return JSON.stringify({ uninstalled: true, id });
  }

  private verifyPackage(id: string): string {
    const record = this.registry.getPlugin(id);
    if (!record) {
      return JSON.stringify({ error: `Package "${id}" is not installed.` });
    }
    const upc = PackageManifestAdapterService.fromPluginManifest(record.plugin.manifest);
    const validation = ZavorthPackageManifestValidator.validate(upc);
    return JSON.stringify({
      id,
      runtimeStatus: record.status,
      manifestValid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
    });
  }

  private createPackage(id: string, rawRoot: unknown): string {
    const root = typeof rawRoot === 'string' && rawRoot.trim() ? rawRoot.trim() : process.cwd();
    try {
      const result = this.scaffold.scaffold({
        root,
        id,
        targetDir: path.join(root, 'plugins', id),
      });
      return JSON.stringify({ created: result.id, targetDir: result.targetDir, files: result.files });
    } catch (err: unknown) {
      return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
    }
  }

  private async installProviderPackages(rawDir: unknown): Promise<string> {
    const dir = typeof rawDir === 'string' ? rawDir.trim() : '';
    if (!dir) {
      return JSON.stringify({ error: 'The install action requires a directory (dir).' });
    }
    const result = await loadDiskProviderPlugins({ customDir: dir });
    return JSON.stringify({ installed: result.loaded, failed: result.failed });
  }
}
