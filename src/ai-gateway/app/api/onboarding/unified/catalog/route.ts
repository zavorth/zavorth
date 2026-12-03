import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';
import { logger } from '@/shared/utils/logger';
import { buildUnifiedOnboardingCatalogPayload } from './buildCatalog';

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) {
    return authError;
  }

  try {
    const requestUrl = new URL(request.url);
    const refreshParam = requestUrl.searchParams.get('refresh');
    const refresh = refreshParam === '1' || refreshParam === 'true';
    const localeParam = requestUrl.searchParams.get('locale') || undefined;

    const catalog = await buildUnifiedOnboardingCatalogPayload({
      projectRoot: process.cwd(),
      refresh,
      locale: localeParam,
      onDebug: (message) => {
        logger.debug(message);
      },
    });
    return NextResponse.json({ success: true, catalog });
  } catch {
    logger.warn('[Unified Onboarding Catalog] failed to build catalog; error details suppressed');
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'ONBOARDING_CATALOG_ERROR',
          message: 'Failed to load unified onboarding catalog.',
        },
      },
      { status: 500 },
    );
  }
}
