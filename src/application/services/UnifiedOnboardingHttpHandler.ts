import { config } from '../../shared/config/index.js';
import { OnboardingApplicationService } from '../../domain/onboarding/application/services/OnboardingApplicationService.js';
import {
  OnboardingScopeSchema,
  OnboardingUnifiedActionSchema,
} from '../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import {
  OnboardingActionValidationError,
  OnboardingIdempotencyConflictError,
  OnboardingRevisionConflictError,
} from '../../domain/onboarding/domain/errors/OnboardingErrors.js';
import { ProviderMeshOnboardingProductService } from '../../domain/providers/catalog/ProviderMeshOnboardingProductService.js';
import { buildUnifiedOnboardingCatalogPayload } from './UnifiedOnboardingCatalogService.js';

export interface UnifiedOnboardingHttpResult {
  readonly status: number;
  readonly body: unknown;
}

export async function handleUnifiedOnboardingHttpRequest(input: {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  readBody?: () => Promise<unknown>;
  projectRoot?: string;
}): Promise<UnifiedOnboardingHttpResult | null> {
  const method = input.method.toUpperCase();
  const projectRoot = input.projectRoot || config.projectRoot || process.cwd();

  if (input.pathname === '/api/onboarding/unified/catalog' && method === 'GET') {
    try {
      const refreshParam = input.searchParams.get('refresh');
      const refresh = refreshParam === '1' || refreshParam === 'true';
      const locale = input.searchParams.get('locale') || undefined;
      const catalog = await buildUnifiedOnboardingCatalogPayload({
        projectRoot,
        probeTimeoutMs: 1500,
        refresh,
        locale,
      });
      return { status: 200, body: { success: true, catalog } };
    } catch {
      return {
        status: 500,
        body: {
          success: false,
          error: {
            code: 'ONBOARDING_CATALOG_ERROR',
            message: 'Failed to load unified onboarding catalog.',
          },
        },
      };
    }
  }

  if (input.pathname === '/api/onboarding/model-picker' && method === 'GET') {
    try {
      const includeAdvanced =
        String(input.searchParams.get('includeAdvanced') || '').toLowerCase() === 'true';
      const product = new ProviderMeshOnboardingProductService().buildProduct({ includeAdvanced });
      return {
        status: 200,
        body: {
          picker: product.picker ?? null,
          providerMeshOnboarding: product.providerMeshOnboarding ?? null,
        },
      };
    } catch {
      return { status: 200, body: { picker: null } };
    }
  }

  if (input.pathname === '/api/onboarding/unified' && method === 'GET') {
    try {
      const parsedScope = OnboardingScopeSchema.safeParse({
        subjectId: input.searchParams.get('subjectId') || undefined,
        workspaceId: input.searchParams.get('workspaceId') || undefined,
      });
      if (!parsedScope.success) {
        return {
          status: 400,
          body: {
            success: false,
            error: {
              code: 'INVALID_ONBOARDING_SCOPE',
              message: 'Invalid onboarding scope.',
            },
          },
        };
      }
      const service = new OnboardingApplicationService({ projectRoot });
      const snapshot = service.getUnifiedSnapshot(parsedScope.data);
      return { status: 200, body: { success: true, snapshot } };
    } catch {
      return {
        status: 500,
        body: {
          success: false,
          error: {
            code: 'ONBOARDING_INTERNAL_ERROR',
            message: 'Unified onboarding operation failed.',
          },
        },
      };
    }
  }

  if (input.pathname === '/api/onboarding/unified' && method === 'POST') {
    let rawBody: unknown;
    try {
      rawBody = input.readBody ? await input.readBody() : undefined;
    } catch {
      return {
        status: 400,
        body: {
          success: false,
          error: {
            code: 'INVALID_JSON',
            message: 'Invalid JSON request body.',
          },
        },
      };
    }

    const validation = OnboardingUnifiedActionSchema.safeParse(rawBody);
    if (!validation.success) {
      return {
        status: 400,
        body: {
          success: false,
          error: {
            code: 'INVALID_ONBOARDING_ACTION',
            message: 'Invalid onboarding action payload.',
          },
        },
      };
    }

    try {
      const service = new OnboardingApplicationService({ projectRoot });
      const result = await service.executeUnifiedActionAsync(validation.data);
      return { status: 200, body: { success: true, ...result } };
    } catch (error: unknown) {
      if (
        error instanceof OnboardingRevisionConflictError ||
        error instanceof OnboardingIdempotencyConflictError
      ) {
        const conflictCode =
          typeof error.code === 'string' && error.code
            ? error.code
            : 'ONBOARDING_REVISION_CONFLICT';
        return {
          status: 409,
          body: {
            success: false,
            error: {
              code: conflictCode,
              message:
                error instanceof OnboardingRevisionConflictError
                  ? 'Onboarding revision conflict. Reload and retry the pending action.'
                  : 'This action identifier was already used for a different payload.',
            },
          },
        };
      }
      if (error instanceof OnboardingActionValidationError) {
        return {
          status: 400,
          body: {
            success: false,
            error: {
              code: 'INVALID_ONBOARDING_ACTION',
              message: error.message,
            },
          },
        };
      }
      return {
        status: 500,
        body: {
          success: false,
          error: {
            code: 'ONBOARDING_INTERNAL_ERROR',
            message: 'Unified onboarding operation failed.',
          },
        },
      };
    }
  }

  return null;
}
