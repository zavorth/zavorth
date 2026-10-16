import { NextResponse } from "next/server";
import { CanvasDynamicLocaleService } from "../../../../../domain/surface/canvas/application/services/CanvasDynamicLocaleService.js";
import { LlmCanvasLocaleTranslationAdapter } from "../../../../../domain/surface/canvas/infrastructure/adapters/LlmCanvasLocaleTranslationAdapter.js";
import { LlmRuntimeService } from "../../../../../domain/providers/infrastructure/llm/LlmRuntimeService.js";

export const runtime = "nodejs";

/**
 * POST /api/locale/resolve - the decoupled dynamic-locale contract.
 *
 * The client sends only the session locale; the SERVER owns the canonical
 * English source, orchestrates the translation runtime (provider-agnostic:
 * NVIDIA, local models, or the memory/disk cache tiers), and returns the
 * translated bundle. The client never knows which provider answered.
 *
 * Body: { sessionLocale: string }  (BCP-47)
 * 200:  { ok: true, result: { locale, strings, source } }
 * 400:  { ok: false, error }       (missing/empty locale)
 */

let localeService: CanvasDynamicLocaleService | null = null;

function getLocaleService(): CanvasDynamicLocaleService {
  if (!localeService) {
    localeService = new CanvasDynamicLocaleService({
      translationPort: new LlmCanvasLocaleTranslationAdapter({
        client: new LlmRuntimeService(),
      }),
    });
  }
  return localeService;
}

export async function POST(request: Request) {
  let body: { sessionLocale?: unknown } = {};
  try {
    body = (await request.json()) as { sessionLocale?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "malformed JSON body" }, { status: 400 });
  }

  const sessionLocale = typeof body.sessionLocale === "string" ? body.sessionLocale.trim() : "";
  if (!sessionLocale) {
    return NextResponse.json(
      { ok: false, error: "sessionLocale is required (BCP-47 tag)" },
      { status: 400 },
    );
  }

  try {
    const { strings, source } = await getLocaleService().resolve(sessionLocale);
    return NextResponse.json({
      ok: true,
      result: { locale: sessionLocale, strings, source },
    });
  } catch (error) {
    // The domain service never throws; this guard keeps the contract total.
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
