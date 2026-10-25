import { NextResponse } from 'next/server';
import { UiExtensionRegistry } from '../../../../domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { UiExtensionDescriptor, UiExtensionSlot } from '../../../../contracts/ui/UiExtensionContract.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';

export async function GET() {
  try {
    const registry = UiExtensionRegistry.getInstance();
    const extensions = registry.listAll();
    return NextResponse.json({
      ok: true,
      extensions,
      count: extensions.length,
    });
  } catch (err: unknown) {
    const error = asErrorLike(err);
    logger.error('[ApiRoute:extensions] Failed to list UI extensions', { error: error.message });
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const slot = typeof body?.slot === 'string' ? (body.slot.trim() as UiExtensionSlot) : undefined;
    const title = typeof body?.title === 'string' ? body.title.trim() : '';

    if (!id || !slot || !title) {
      return NextResponse.json(
        { ok: false, error: 'Fields "id", "slot", and "title" are required to register a UI extension.' },
        { status: 400 },
      );
    }

    const descriptor: UiExtensionDescriptor = {
      id,
      slot,
      title,
      description: typeof body.description === 'string' ? body.description : undefined,
      componentCode: typeof body.componentCode === 'string' ? body.componentCode : undefined,
      metadata: typeof body.metadata === 'object' && body.metadata !== null ? (body.metadata as Record<string, unknown>) : undefined,
      enabled: body.enabled !== false,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const registry = UiExtensionRegistry.getInstance();
    registry.register(descriptor);

    logger.info(`[ApiRoute:extensions] Registered UI extension "${id}" in slot "${slot}" via HTTP API`);

    return NextResponse.json({
      ok: true,
      registered: descriptor,
    });
  } catch (err: unknown) {
    const error = asErrorLike(err);
    logger.error('[ApiRoute:extensions] Failed to register UI extension', { error: error.message });
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }
}
