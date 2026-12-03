import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import ts from 'typescript';
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { registerDynamicToken, type ServiceToken } from '../../../../bootstrap/ServiceTokens.js';
import { UiExtensionRegistry } from '../../../../domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { UiExtensionDescriptor } from '../../../../contracts/ui/UiExtensionContract.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface HotLoadResult {
  readonly success: boolean;
  readonly filePath: string;
  readonly module?: unknown;
  readonly hotSwappedServices: readonly string[];
  readonly registeredUiExtensions: readonly string[];
  readonly error?: string;
}

export class DynamicModuleHotLoader {
  private static instance: DynamicModuleHotLoader | null = null;

  public static getInstance(): DynamicModuleHotLoader {
    if (!DynamicModuleHotLoader.instance) {
      DynamicModuleHotLoader.instance = new DynamicModuleHotLoader();
    }
    return DynamicModuleHotLoader.instance;
  }

  public static resetInstance(): void {
    DynamicModuleHotLoader.instance = null;
  }

  public async hotLoadFile(filePath: string): Promise<HotLoadResult> {
    const resolvedPath = path.resolve(filePath);
    if (!fs.existsSync(resolvedPath)) {
      return {
        success: false,
        filePath: resolvedPath,
        hotSwappedServices: [],
        registeredUiExtensions: [],
        error: `File does not exist on disk: ${resolvedPath}`,
      };
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    if (!['.js', '.mjs', '.cjs', '.ts', '.tsx'].includes(ext)) {
      return {
        success: true,
        filePath: resolvedPath,
        hotSwappedServices: [],
        registeredUiExtensions: [],
      };
    }

    try {
      let loadedModule: Record<string, unknown>;
      try {
        const fileUrl = `${pathToFileURL(resolvedPath).href}?update=${Date.now()}`;
        loadedModule = (await import(fileUrl)) as Record<string, unknown>;
      } catch (importErr: unknown) {
        const msg = asErrorLike(importErr).message;
        // Under CJS test harnesses (ts-jest) the dynamic import is lowered to
        // require(), which treats the cache-busting query as part of the file
        // name. Loader/resolution failures fall back to transpiling the module
        // to CJS and evaluating it directly, so hot-load works identically in
        // ESM runtime and CJS harnesses.
        const loaderFailure =
          msg.includes('experimental-vm-modules')
          || msg.includes('ENOENT')
          || msg.includes('ERR_MODULE_NOT_FOUND')
          || msg.includes('ERR_REQUIRE_ESM')
          || msg.includes('Cannot find module');
        if (loaderFailure) {
          const fileContent = fs.readFileSync(resolvedPath, 'utf8');
          const transpiled = ts.transpileModule(fileContent, {
            compilerOptions: {
              module: ts.ModuleKind.CommonJS,
              target: ts.ScriptTarget.ES2022,
            },
          });
          const modExports: Record<string, unknown> = {};
          const cjsWrapper = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled.outputText);
          const req = createRequire(resolvedPath);
          const mod = { exports: modExports };
          cjsWrapper(modExports, req, mod, resolvedPath, path.dirname(resolvedPath));
          loadedModule = mod.exports;
        } else {
          throw importErr;
        }
      }

      const hotSwappedServices: string[] = [];
      const registeredUiExtensions: string[] = [];

      // 1. Inspect for UI Extension descriptors
      if (loadedModule.uiExtension && typeof loadedModule.uiExtension === 'object') {
        const desc = loadedModule.uiExtension as UiExtensionDescriptor;
        UiExtensionRegistry.getInstance().register(desc);
        registeredUiExtensions.push(desc.id);
      }
      if (Array.isArray(loadedModule.uiExtensions)) {
        for (const extDesc of loadedModule.uiExtensions) {
          if (extDesc && typeof extDesc === 'object' && typeof (extDesc as UiExtensionDescriptor).id === 'string') {
            UiExtensionRegistry.getInstance().register(extDesc as UiExtensionDescriptor);
            registeredUiExtensions.push((extDesc as UiExtensionDescriptor).id);
          }
        }
      }

      // 2. Inspect for ServiceToken / Service instance registration
      if (loadedModule.serviceToken) {
        let token: ServiceToken<unknown> | null = null;
        if (typeof loadedModule.serviceToken === 'string') {
          token = registerDynamicToken(loadedModule.serviceToken);
        } else if (
          loadedModule.serviceToken &&
          typeof loadedModule.serviceToken === 'object' &&
          'id' in (loadedModule.serviceToken as Record<string, unknown>)
        ) {
          token = loadedModule.serviceToken as ServiceToken<unknown>;
        }

        if (token) {
          const factoryOrInstance = loadedModule.serviceInstance ?? loadedModule.default;
          if (factoryOrInstance !== undefined) {
            const instance =
              typeof factoryOrInstance === 'function' &&
              factoryOrInstance.prototype &&
              factoryOrInstance.prototype.constructor === factoryOrInstance
                ? new (factoryOrInstance as new () => unknown)()
                : factoryOrInstance;
            ServiceRegistry.hotSwap(token, instance);
            hotSwappedServices.push(token.description || String(token));
          }
        }
      }

      logger.info('[DynamicModuleHotLoader] Successfully hot-loaded module', {
        filePath: resolvedPath,
        hotSwappedServices,
        registeredUiExtensions,
      });

      return {
        success: true,
        filePath: resolvedPath,
        module: loadedModule,
        hotSwappedServices,
        registeredUiExtensions,
      };
    } catch (err: unknown) {
      const errorMsg = asErrorLike(err).message;
      logger.error('[DynamicModuleHotLoader] Failed to hot-load module', {
        filePath: resolvedPath,
        error: errorMsg,
      });
      return {
        success: false,
        filePath: resolvedPath,
        hotSwappedServices: [],
        registeredUiExtensions: [],
        error: errorMsg,
      };
    }
  }
}
