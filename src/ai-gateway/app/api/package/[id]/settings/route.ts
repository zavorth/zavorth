import { NextResponse } from "next/server";
import { requireStrictManagementAuth } from "@/lib/api/requireManagementAuth";
import { ZavorthPackageManifestValidator } from '../../../../../../contracts/package/ZavorthPackageManifestValidator.js';
import { PackageSettingsService } from '../../../../../../domain/ecosystem/package-manifests/PackageSettingsService.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
import { logger } from '@/shared/utils/logger';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;

  try {
    const { id } = await context.params;
    const stored = PackageSettingsService.getDefault().getStoredSettings(id);
    return NextResponse.json({ packageId: id, stored });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] package settings read failed', error);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { manifest?: unknown; values?: unknown };
    if (!body.manifest || typeof body.manifest !== 'object') {
      return NextResponse.json({ error: 'manifest is required' }, { status: 400 });
    }
    if (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)) {
      return NextResponse.json({ error: 'values must be an object' }, { status: 400 });
    }

    const validation = ZavorthPackageManifestValidator.validate(body.manifest);
    if (!validation.valid || !validation.manifest) {
      return NextResponse.json({ error: 'Invalid package manifest', details: validation.errors }, { status: 400 });
    }
    if (validation.manifest.id !== id) {
      return NextResponse.json({ error: `Manifest id "${validation.manifest.id}" does not match "${id}"` }, { status: 400 });
    }

    const service = PackageSettingsService.getDefault();
    const form = service.buildSettingsForm(validation.manifest);
    const stored = await service.applySettingsValues(validation.manifest, body.values as Record<string, unknown>);
    return NextResponse.json({ packageId: id, form, stored });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] package settings apply failed', error);
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
