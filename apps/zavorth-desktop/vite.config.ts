import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import fs from 'node:fs'
import path from 'path'

// The design system is consumed from source, so the theme boot script is
// imported from the same place the renderer imports it. The relative path is
// deliberate: the workspace link is not installed, so the package name cannot
// be resolved from the config file at build time.
import { ZAVORTH_THEME_BOOT_SCRIPT } from '../../packages/zavorth-ui/src/themes/storage'

/**
 * Paints the chosen theme on the very first frame.
 *
 * The bundle loads after the document is parsed, so without this the window
 * would open on the default palette and then jump to the operator's theme —
 * a flash of the wrong product. The script is the one piece of code that
 * runs before the product exists, and it is owned by the design system so
 * there is exactly one copy of it.
 */
function themeBootPlugin(): Plugin {
  return {
    name: 'zavorth-theme-boot',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html,
        tags: [
          {
            tag: 'script',
            children: ZAVORTH_THEME_BOOT_SCRIPT,
            injectTo: 'head-prepend',
          },
        ],
      }),
    },
  }
}

interface SsrCatalogModule {
  buildUnifiedOnboardingCatalogPayload: (options?: {
    projectRoot?: string;
    probeTimeoutMs?: number;
    refresh?: boolean;
    locale?: string;
  }) => Promise<unknown>;
}

interface SsrOnboardingServiceInstance {
  getUnifiedSnapshot: (scope: { subjectId: string; workspaceId: string }) => unknown;
  executeUnifiedActionAsync: (input: unknown) => Promise<Record<string, unknown>>;
}

interface SsrOnboardingServiceModule {
  OnboardingApplicationService: new (options?: {
    projectRoot?: string;
  }) => SsrOnboardingServiceInstance;
}

interface ZodSafeParseSuccess<T> {
  success: true;
  data: T;
}

interface ZodSafeParseFailure {
  success: false;
  error: {
    issues?: Array<{ message?: string }>;
  };
}

interface SsrContractsModule {
  OnboardingScopeSchema: {
    safeParse: (input: unknown) => ZodSafeParseSuccess<{ subjectId: string; workspaceId: string }> | ZodSafeParseFailure;
  };
  OnboardingUnifiedActionSchema: {
    safeParse: (input: unknown) => ZodSafeParseSuccess<unknown> | ZodSafeParseFailure;
  };
}

interface SsrErrorsModule {
  OnboardingActionValidationError: new (...args: never[]) => Error;
  OnboardingIdempotencyConflictError: new (...args: never[]) => Error & { code?: string };
  OnboardingRevisionConflictError: new (...args: never[]) => Error & { code?: string };
}

interface SsrModelPickerModule {
  ProviderMeshOnboardingProductService: new () => {
    buildProduct: (options: { includeAdvanced?: boolean }) => {
      picker?: unknown;
      providerMeshOnboarding?: unknown;
    };
  };
}

interface SsrEvidenceAdapterModule {
  LocalOnboardingJourneyEvidenceAdapter: new (options?: {
    projectRoot?: string;
    providerDoctor?: {
      inspect: () => {
        activeProviderName: string;
        activeModelName: string;
        readyProviders: Array<{ id: string; effectiveProviderName: string }>;
        pendingConfigProviders: Array<unknown>;
        probeProviders: Array<unknown>;
      };
    };
  }) => unknown;
}

interface SsrOnboardingServiceWithEvidenceModule {
  OnboardingApplicationService: new (options?: {
    projectRoot?: string;
    evidence?: unknown;
  }) => SsrOnboardingServiceInstance;
}

interface SsrUniversalCatalogModule {
  UNIVERSAL_PROVIDER_CATALOG: Array<{
    id: string;
    name: string;
    category: string;
    runtimeSupported: boolean;
  }>;
  isProviderConfigured: (providerId: string) => boolean;
  resolveProviderDefaultModel: (providerId: string) => string;
}

function toViteModuleId(absPath: string): string {
  return absPath.replace(/\\/g, '/');
}

function sendJsonResponse(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readRequestJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return undefined;
  }
  return JSON.parse(raw) as unknown;
}

function unifiedOnboardingDevPlugin(): Plugin {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const buildCatalogId = toViteModuleId(
    path.resolve(repoRoot, 'src/application/services/UnifiedOnboardingCatalogService.ts'),
  );
  const serviceId = toViteModuleId(
    path.resolve(repoRoot, 'src/domain/onboarding/application/services/OnboardingApplicationService.ts'),
  );
  const contractsId = toViteModuleId(
    path.resolve(repoRoot, 'src/domain/onboarding/contracts/OnboardingJourneyContracts.ts'),
  );
  const errorsId = toViteModuleId(
    path.resolve(repoRoot, 'src/domain/onboarding/domain/errors/OnboardingErrors.ts'),
  );
  const modelPickerId = toViteModuleId(
    path.resolve(repoRoot, 'src/domain/providers/catalog/ProviderMeshOnboardingProductService.ts'),
  );
  const bridgeId = toViteModuleId(
    path.resolve(repoRoot, 'src/shared/infrastructure/providers/ProviderControlPlaneOpsBridge.ts'),
  );
  const evidenceAdapterId = toViteModuleId(
    path.resolve(repoRoot, 'src/application/services/LocalOnboardingJourneyEvidenceAdapter.ts'),
  );
  const universalCatalogId = toViteModuleId(
    path.resolve(repoRoot, 'src/domain/providers/catalog/UniversalProviderCatalog.ts'),
  );

  async function createDevOnboardingService(
    server: ViteDevServer,
  ): Promise<SsrOnboardingServiceInstance> {
    const serviceMod = (await server.ssrLoadModule(serviceId)) as SsrOnboardingServiceWithEvidenceModule;
    try {
      const bridgeMod = await server.ssrLoadModule(bridgeId);
      const globalWithRequire = globalThis as { require?: (id: string) => unknown };
      if (typeof globalWithRequire.require !== 'function') {
        globalWithRequire.require = (moduleId: string): unknown => {
          if (moduleId.includes('ProviderControlPlaneOpsBridge')) {
            return bridgeMod;
          }
          throw new Error(`Unsupported dynamic require in Vite SSR: ${moduleId}`);
        };
      }
      return new serviceMod.OnboardingApplicationService({ projectRoot: repoRoot });
    } catch {
      const [evidenceMod, catalogMod] = (await Promise.all([
        server.ssrLoadModule(evidenceAdapterId),
        server.ssrLoadModule(universalCatalogId),
      ])) as [SsrEvidenceAdapterModule, SsrUniversalCatalogModule];

      const fallbackDoctor = {
        inspect: () => {
          const readyProviders = catalogMod.UNIVERSAL_PROVIDER_CATALOG
            .filter((entry) => entry.runtimeSupported && entry.category !== 'local' && catalogMod.isProviderConfigured(entry.id))
            .map((entry) => ({ id: entry.id, effectiveProviderName: entry.id }));
          const primary = readyProviders[0]?.id ?? '';
          const activeModelName = primary ? catalogMod.resolveProviderDefaultModel(primary) : '';
          return {
            activeProviderName: primary,
            activeModelName,
            readyProviders,
            pendingConfigProviders: readyProviders.length === 0 ? [{ id: 'openai' }] : [],
            probeProviders: [{ id: 'ollama' }],
          };
        },
      };
      const evidence = new evidenceMod.LocalOnboardingJourneyEvidenceAdapter({
        projectRoot: repoRoot,
        providerDoctor: fallbackDoctor,
      });
      return new serviceMod.OnboardingApplicationService({
        projectRoot: repoRoot,
        evidence,
      });
    }
  }

  return {
    name: 'zavorth-unified-onboarding-dev-api',
    enforce: 'pre',
    resolveId(source: string, importer: string | undefined, options: { ssr?: boolean }) {
      if (!options?.ssr || !importer || !source.startsWith('.') || !source.endsWith('.js')) {
        return null;
      }
      const cleanImporter = importer.split('?')[0];
      if (!cleanImporter.replace(/\\/g, '/').includes('/src/')) {
        return null;
      }
      const resolvedBase = path.resolve(path.dirname(cleanImporter), source.slice(0, -3));
      const tsCandidate = `${resolvedBase}.ts`;
      if (fs.existsSync(tsCandidate)) {
        return toViteModuleId(tsCandidate);
      }
      const tsxCandidate = `${resolvedBase}.tsx`;
      if (fs.existsSync(tsxCandidate)) {
        return toViteModuleId(tsxCandidate);
      }
      return null;
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const { pathname } = requestUrl;

        if (
          pathname !== '/api/onboarding/unified' &&
          pathname !== '/api/onboarding/unified/catalog' &&
          pathname !== '/api/onboarding/model-picker'
        ) {
          next();
          return;
        }

        try {
          if (pathname === '/api/onboarding/unified/catalog' && req.method === 'GET') {
            const catalogMod = (await server.ssrLoadModule(buildCatalogId)) as SsrCatalogModule;
            const refreshParam = requestUrl.searchParams.get('refresh');
            const refresh = refreshParam === '1' || refreshParam === 'true';
            const localeParam = requestUrl.searchParams.get('locale') || undefined;
            const catalog = await catalogMod.buildUnifiedOnboardingCatalogPayload({
              projectRoot: repoRoot,
              probeTimeoutMs: 80,
              refresh,
              locale: localeParam,
            });
            sendJsonResponse(res, 200, { success: true, catalog });
            return;
          }

          if (pathname === '/api/onboarding/model-picker' && req.method === 'GET') {
            try {
              const pickerMod = (await server.ssrLoadModule(modelPickerId)) as SsrModelPickerModule;
              const includeAdvanced =
                String(requestUrl.searchParams.get('includeAdvanced') || '').toLowerCase() === 'true';
              const product = new pickerMod.ProviderMeshOnboardingProductService().buildProduct({
                includeAdvanced,
              });
              sendJsonResponse(res, 200, {
                picker: product.picker ?? null,
                providerMeshOnboarding: product.providerMeshOnboarding ?? null,
              });
            } catch {
              sendJsonResponse(res, 200, { picker: null });
            }
            return;
          }

          if (pathname === '/api/onboarding/unified' && req.method === 'GET') {
            const contractsMod = (await server.ssrLoadModule(contractsId)) as SsrContractsModule;

            const parsedScope = contractsMod.OnboardingScopeSchema.safeParse({
              subjectId: requestUrl.searchParams.get('subjectId') || undefined,
              workspaceId: requestUrl.searchParams.get('workspaceId') || undefined,
            });
            if (!parsedScope.success) {
              sendJsonResponse(res, 400, {
                success: false,
                error: { code: 'INVALID_ONBOARDING_SCOPE', message: 'Invalid onboarding scope.' },
              });
              return;
            }

            const service = await createDevOnboardingService(server);
            const snapshot = service.getUnifiedSnapshot(parsedScope.data);
            sendJsonResponse(res, 200, { success: true, snapshot });
            return;
          }

          if (pathname === '/api/onboarding/unified' && req.method === 'POST') {
            const [contractsMod, errorsMod] = (await Promise.all([
              server.ssrLoadModule(contractsId),
              server.ssrLoadModule(errorsId),
            ])) as [SsrContractsModule, SsrErrorsModule];

            let rawBody: unknown;
            try {
              rawBody = await readRequestJson(req);
            } catch {
              sendJsonResponse(res, 400, {
                success: false,
                error: { code: 'INVALID_JSON', message: 'Invalid JSON request body.' },
              });
              return;
            }

            const validation = contractsMod.OnboardingUnifiedActionSchema.safeParse(rawBody);
            if (!validation.success) {
              sendJsonResponse(res, 400, {
                success: false,
                error: {
                  code: 'INVALID_ONBOARDING_ACTION',
                  message: validation.error.issues?.[0]?.message || 'Invalid onboarding action.',
                },
              });
              return;
            }

            const service = await createDevOnboardingService(server);
            try {
              const result = await service.executeUnifiedActionAsync(validation.data);
              sendJsonResponse(res, 200, { success: true, ...result });
            } catch (error: unknown) {
              if (
                error instanceof errorsMod.OnboardingRevisionConflictError ||
                error instanceof errorsMod.OnboardingIdempotencyConflictError
              ) {
                const conflictCode =
                  typeof error.code === 'string' && error.code
                    ? error.code
                    : 'ONBOARDING_REVISION_CONFLICT';
                sendJsonResponse(res, 409, {
                  success: false,
                  error: {
                    code: conflictCode,
                    message:
                      error instanceof errorsMod.OnboardingRevisionConflictError
                        ? 'Onboarding revision conflict. Reload and retry the pending action.'
                        : 'This action identifier was already used for a different payload.',
                  },
                });
                return;
              }
              if (error instanceof errorsMod.OnboardingActionValidationError) {
                sendJsonResponse(res, 400, {
                  success: false,
                  error: { code: 'INVALID_ONBOARDING_ACTION', message: error.message },
                });
                return;
              }
              sendJsonResponse(res, 500, {
                success: false,
                error: {
                  code: 'ONBOARDING_INTERNAL_ERROR',
                  message: 'Unified onboarding operation failed.',
                },
              });
            }
            return;
          }

          sendJsonResponse(res, 405, {
            success: false,
            error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
          });
        } catch {
          sendJsonResponse(res, 500, {
            success: false,
            error: {
              code: 'ONBOARDING_INTERNAL_ERROR',
              message: 'Unified onboarding operation failed.',
            },
          });
        }
      });
    },
  };
}

const onboardingApiTarget = process.env.ZAVORTH_ONBOARDING_API_URL?.trim();

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    themeBootPlugin(),
    ...(onboardingApiTarget ? [] : [unifiedOnboardingDevPlugin()]),
  ],
  resolve: {
    alias: {
      // The shared design system is consumed from source: the repository is
      // not an npm workspace, so there is no package to install.
      '@zavorth/core': path.resolve(import.meta.dirname, '../../packages/zavorth-core/src/index.ts'),
      '@zavorth/ui': path.resolve(import.meta.dirname, '../../packages/zavorth-ui/src'),
      '@zavorth/gateway-client': path.resolve(import.meta.dirname, '../../packages/gateway-client/src'),
      '@zavorth/gateway-client-core': path.resolve(import.meta.dirname, '../../packages/gateway-client-core/src'),
      '@zavorth/gateway-protocol': path.resolve(import.meta.dirname, '../../packages/gateway-protocol/src'),
      '@': path.resolve(import.meta.dirname, './src'),
    },
    // The design system carries its own React as a development dependency.
    // Without dedupe the renderer would load two copies and hooks would break.
    dedupe: ['react', 'react-dom'],
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
    ...(onboardingApiTarget
      ? {
          proxy: {
            '/api/onboarding': {
              target: onboardingApiTarget,
              changeOrigin: true,
            },
          },
        }
      : {}),
  },
  ssr: {
    noExternal: ['zod'],
  },
  preview: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
})
