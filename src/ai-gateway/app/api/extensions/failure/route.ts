import { NextResponse } from 'next/server';
import { getSystemLifecycleBus } from '../../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { UiExtensionRegistry } from '../../../../../domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { UiExtensionSlot } from '../../../../../contracts/ui/UiExtensionContract.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { logger } from '../../../../../logger.js';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const id = typeof body?.id === 'string' ? body.id : typeof body?.extensionId === 'string' ? body.extensionId : 'unknown-extension';
    const slot = (typeof body?.slot === 'string' ? body.slot : 'dashboard.widget') as UiExtensionSlot;
    const errorMsg = typeof body?.error === 'string' ? body.error : 'Unknown UI extension failure';

    logger.warn(`[ApiRoute:extensions/failure] Received UI extension failure for "${id}" in slot "${slot}": ${errorMsg}`);

    UiExtensionRegistry.getInstance().recordFailure(id, slot, new Error(errorMsg));

    return NextResponse.json({ ok: true, id, slot });
  } catch (err: unknown) {
    const error = asErrorLike(err);
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }
}
