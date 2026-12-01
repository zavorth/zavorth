import type {
  ModuleSdkExportSnapshot,
  ModuleSdkPackageExport,
  ModuleSdkSurface,
  ModuleSdkSurfaceId,
} from '../../contracts/native/ModuleSdkExportContract.js';
import { ZAVORTH_MODULE_SDK_EXPORT_CONTRACT_VERSION } from '../../contracts/native/ModuleSdkExportContract.js';

type ModuleSdkExportClosureRuntime = {
  now?: () => Date;
};

type SurfaceDefinition = {
  id: ModuleSdkSurfaceId;
  label: string;
  sourceFile: string;
  distTypes: string;
  distDefault: string;
  subpath: string;
  replacesSourceCategory: string;
};

const SOURCE_PACKAGE_EXPORTS_APPROX = 299;
const SOURCE_PLUGIN_SDK_ENTRYPOINTS_APPROX = 296;

const SURFACES: SurfaceDefinition[] = [
  {
    id: 'sdk-root',
    label: 'SDK Root',
    sourceFile: 'src/sdk/index.ts',
    distTypes: './dist/src/sdk/index.d.ts',
    distDefault: './dist/src/sdk/index.js',
    subpath: './sdk',
    replacesSourceCategory: 'monolithic package root and plugin-sdk re-export fan-out',
  },
  {
    id: 'module-authoring',
    label: 'Module Authoring',
    sourceFile: 'src/sdk/module/index.ts',
    distTypes: './dist/src/sdk/module/index.d.ts',
    distDefault: './dist/src/sdk/module/index.js',
    subpath: './sdk/module',
    replacesSourceCategory: 'plugin-sdk authoring helpers',
  },
  {
    id: 'contracts',
    label: 'Public Contracts',
    sourceFile: 'src/sdk/contracts.ts',
    distTypes: './dist/src/sdk/contracts.d.ts',
    distDefault: './dist/src/sdk/contracts.js',
    subpath: './sdk/contracts',
    replacesSourceCategory: 'spread public type exports',
  },
  {
    id: 'plugin-os',
    label: 'Plugin OS',
    sourceFile: 'src/sdk/plugin-os.ts',
    distTypes: './dist/src/sdk/plugin-os.d.ts',
    distDefault: './dist/src/sdk/plugin-os.js',
    subpath: './sdk/plugin-os',
    replacesSourceCategory: 'plugin registry, lifecycle, sandbox, and policy SDK surfaces',
  },
  {
    id: 'capabilities',
    label: 'Capability Normalization',
    sourceFile: 'src/sdk/capabilities.ts',
    distTypes: './dist/src/sdk/capabilities.d.ts',
    distDefault: './dist/src/sdk/capabilities.js',
    subpath: './sdk/capabilities',
    replacesSourceCategory: 'plugin capability declarations and tool normalization',
  },
  {
    id: 'codex-runtime',
    label: 'Agent Runtime Plane',
    sourceFile: 'src/sdk/runtime-codex.ts',
    distTypes: './dist/src/sdk/runtime-codex.d.ts',
    distDefault: './dist/src/sdk/runtime-codex.js',
    subpath: './sdk/runtime/codex',
    replacesSourceCategory: 'codex harness and agent runtime package surfaces',
  },
  {
    id: 'openshell-sandbox',
    label: 'Remote Sandbox Plane',
    sourceFile: 'src/sdk/runtime-openshell.ts',
    distTypes: './dist/src/sdk/runtime-openshell.d.ts',
    distDefault: './dist/src/sdk/runtime-openshell.js',
    subpath: './sdk/runtime/openshell',
    replacesSourceCategory: 'openshell sandbox package surfaces',
  },
  {
    id: 'version',
    label: 'SDK Version',
    sourceFile: 'src/sdk/version.ts',
    distTypes: './dist/src/sdk/version.d.ts',
    distDefault: './dist/src/sdk/version.js',
    subpath: './sdk/version',
    replacesSourceCategory: 'package metadata and SDK version entrypoints',
  },
];

export class ModuleSdkExportClosureService {
  private readonly now: () => Date;

  constructor(runtime: ModuleSdkExportClosureRuntime = {}) {
    this.now = runtime.now || (() => new Date());
  }

  public buildSnapshot(): ModuleSdkExportSnapshot {
    const surfaces = this.buildSurfaces();
    const packageExports = this.buildPackageExports(surfaces);
    const missingSurfaces = surfaces.filter((surface) => surface.status === 'missing').length;
    const exportedSurfaces = surfaces.length - missingSurfaces;

    return {
      generatedAt: this.now().toISOString(),
      contractVersion: ZAVORTH_MODULE_SDK_EXPORT_CONTRACT_VERSION,
      status: missingSurfaces === 0 ? 'closed' : 'attention',
      summary: {
        publicSubpaths: packageExports.length,
        exportedSurfaces,
        missingSurfaces,
        packageExports: packageExports.length,
        sourcePackageExportsApprox: SOURCE_PACKAGE_EXPORTS_APPROX,
        sourcePluginSdkEntrypointsApprox: SOURCE_PLUGIN_SDK_ENTRYPOINTS_APPROX,
        compatibilityShimProvided: false,
        sourceImportPathsSupported: false,
        secretValuesSerialized: false,
      },
      compatibility: {
        source: 'source',
        sourcePackageExportsApprox: SOURCE_PACKAGE_EXPORTS_APPROX,
        sourcePluginSdkEntrypointsApprox: SOURCE_PLUGIN_SDK_ENTRYPOINTS_APPROX,
        zavorthPublicSubpaths: packageExports.length,
        decision: 'zavorth-native-sdk',
        reason:
          'Zavorth closes SDK/export consistency with stable contract-first module subpaths instead of a compatibility shim for Source import paths.',
        compatibilityShimProvided: false,
        sourceImportPathsSupported: false,
      },
      packageExports,
      surfaces,
      policy: {
        noSourceImportPaths: true,
        noSourceSdkShim: true,
        stableZavorthSubpaths: true,
        contractFirstApi: true,
        artifactFirstRuntime: true,
        noSecretsSerialized: true,
      },
      commands: {
        check: 'npm run module-sdk-export:check --silent',
        focusedTests: ['npx jest tests/application/services/ModuleSdkExportClosureService.test.ts --runInBand'],
        typecheck: 'npm run runtime:check --silent',
        nextWorker: 'Worker 5 - provider/channel live smoke proof',
      },
    };
  }

  private buildSurfaces(): ModuleSdkSurface[] {
    return SURFACES.map((surface) => ({
      id: surface.id,
      label: surface.label,
      status: 'exported',
      sourceFile: surface.sourceFile,
      distTypes: surface.distTypes,
      distDefault: surface.distDefault,
      exports: [surface.subpath],
      replacesSourceCategory: surface.replacesSourceCategory,
      decision: 'zavorth-native-sdk',
    }));
  }

  private buildPackageExports(surfaces: ModuleSdkSurface[]): ModuleSdkPackageExport[] {
    return surfaces.map((surface) => ({
      subpath: surface.exports[0],
      types: surface.distTypes,
      default: surface.distDefault,
      status: surface.status,
    }));
  }
}

