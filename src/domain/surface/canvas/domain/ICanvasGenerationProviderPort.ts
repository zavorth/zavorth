/**
 * ICanvasGenerationProviderPort — abstract generation port for the Z-Canvas
 * engine (Marco G1). The CanvasPromptGenerationService depends exclusively
 * on this port — every provider (LLM SDK, local model, canned fixtures) plugs in
 * behind it without leaking SDK types into the canvas domain.
 *
 * Contract: implementations return an UNTRUSTED structured payload of any
 * shape. Schema validation, normalization and defensive fallback are owned
 * by the canvas application layer, never by the provider.
 */

export interface CanvasGenerationRequest {
  /** The user's natural-language canvas request. */
  prompt: string;
  /** Optional structured context (workspace facts, entity summaries, preferences). */
  context?: Record<string, unknown>;
}

export interface ICanvasGenerationProviderPort {
  /**
   * Produces a structured canvas payload candidate for the given request.
   * The returned value is UNTRUSTED: it may be malformed, partial or empty —
   * the application layer validates it against the canonical node schemas.
   */
  generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown>;
}
