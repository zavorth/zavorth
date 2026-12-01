import { sha256Hex } from "@zavorth/normalization-core/node-crypto";
import type {
  SessionSystemPromptCacheRegion,
  SessionSystemPromptReport,
  SessionSystemPromptStage,
  SessionSystemPromptSubmission,
} from "../../../config/sessions/session-system-prompt-report.js";
import {
  appendSystemPromptCompositionStage,
  normalizeSessionSystemPromptComposition,
} from "../../system-prompt-composition.js";
import { publishSystemPromptComposition } from "../../system-prompt-report.js";

export type ProviderPromptCompositionObservation = {
  /**
   * Outer identity of the measured boundary: the request payload when the
   * provider transport was not encoded, the encoded wire body otherwise.
   */
  kind: "payload" | "wire";
  digest: string;
  byteWeight: number;
  generatedAt: number;
  /**
   * Post-onPayload payload identity, retained when the request was encoded.
   * Both identities describe one preparation and are published together.
   */
  payloadDigest?: string;
  payloadByteWeight?: number;
};

/** Measured identity of one provider preparation. */
export type ProviderPromptCompositionMeasurement = {
  digest: string;
  byteWeight: number;
  payloadDigest?: string;
  payloadByteWeight?: number;
};

/**
 * Builds the single coherent observation for one provider preparation.
 *
 * An encoded request measures two real boundaries (the post-onPayload payload
 * and the encoded wire body). They describe one preparation, so they travel in
 * one notification instead of two half-updated events.
 */
export function buildProviderPromptCompositionObservation(
  measurement: ProviderPromptCompositionMeasurement,
  options: { encode: boolean; generatedAt: number },
): ProviderPromptCompositionObservation {
  if (!options.encode) {
    return {
      kind: "payload",
      digest: measurement.digest,
      byteWeight: measurement.byteWeight,
      generatedAt: options.generatedAt,
    };
  }
  return {
    kind: "wire",
    digest: measurement.digest,
    byteWeight: measurement.byteWeight,
    generatedAt: options.generatedAt,
    ...(measurement.payloadDigest === undefined
      ? {}
      : { payloadDigest: measurement.payloadDigest }),
    ...(measurement.payloadByteWeight === undefined
      ? {}
      : { payloadByteWeight: measurement.payloadByteWeight }),
  };
}

/** Records a logical prompt boundary without replacing the report's initial legacy hash. */
export function recordEmbeddedSystemPromptStage(
  report: SessionSystemPromptReport | undefined,
  input: {
    stage: SessionSystemPromptStage;
    cacheRegion: SessionSystemPromptCacheRegion;
    systemPrompt: string;
    generatedAt: number;
    submission?: SessionSystemPromptSubmission;
  },
): void {
  const composition = normalizeSessionSystemPromptComposition(report?.composition);
  if (!report || !composition) {
    return;
  }
  const hash = sha256Hex(input.systemPrompt);
  publishSystemPromptComposition(
    report,
    appendSystemPromptCompositionStage(composition, {
      stage: input.stage,
      cacheRegion: input.cacheRegion,
      chars: input.systemPrompt.length,
      hash,
      scope: "system-prompt",
      generatedAt: input.generatedAt,
      ...(input.submission === undefined ? {} : { submission: input.submission }),
    }),
  );
}

/**
 * Records only the digest and size already measured at the provider boundary.
 *
 * One encoded preparation measures the post-onPayload payload and the wire
 * body; both identities arrive in the same observation and are recorded as the
 * two real boundaries they are.
 */
export function recordProviderPromptComposition(
  report: SessionSystemPromptReport | undefined,
  observation: ProviderPromptCompositionObservation,
): void {
  const composition = normalizeSessionSystemPromptComposition(report?.composition);
  if (!report || !composition) {
    return;
  }
  let next = composition;
  if (
    observation.kind === "wire" &&
    observation.payloadDigest !== undefined &&
    observation.payloadByteWeight !== undefined
  ) {
    next = appendSystemPromptCompositionStage(next, {
      stage: "provider-payload",
      cacheRegion: "outside-cache",
      chars: observation.payloadByteWeight,
      hash: observation.payloadDigest,
      scope: "provider-request-payload",
      generatedAt: observation.generatedAt,
      submission: "provider-api",
    });
  }
  next = appendSystemPromptCompositionStage(next, {
    stage: observation.kind === "payload" ? "provider-payload" : "provider-wire",
    cacheRegion: "outside-cache",
    chars: observation.byteWeight,
    hash: observation.digest,
    scope:
      observation.kind === "payload" ? "provider-request-payload" : "provider-wire-body",
    generatedAt: observation.generatedAt,
    submission: "provider-api",
  });
  publishSystemPromptComposition(report, next);
}
