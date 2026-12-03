import type { CliBackendConfig } from "../../plugins/cli-backend.types.js";
import type {
  SessionSystemPromptCacheRegion,
  SessionSystemPromptReport,
  SessionSystemPromptSubmission,
} from "../../config/sessions/session-system-prompt-report.js";
import { sha256Hex } from "@zavorth/normalization-core/node-crypto";
/**
 * Imports resolve the AI package by source path on purpose.
 *
 * The `@zavorth/ai` alias exists only in the cockpit tsconfig paths and in the
 * published package exports (which expose built `dist` files). The root Jest
 * runner maps `@zavorth/*` to `<rootDir>/src/*`, and this checkout has no
 * `@zavorth/ai` entry in `node_modules`, so the alias resolves nowhere at
 * runtime or in tests. This subpath has no alias mapping at all.
 */
import {
  splitSystemPromptCacheBoundary,
  stripSystemPromptCacheBoundary,
} from "../../../packages/ai/src/utils/system-prompt-cache-boundary.js";
import {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  normalizeSessionSystemPromptComposition,
} from "../system-prompt-composition.js";
import {
  buildSystemPromptReport,
  publishSystemPromptComposition,
} from "../system-prompt-report.js";

export type CliSystemPromptTransport = "argv" | "file" | "plugin" | "node";
export type CliSystemPromptDelivery = {
  submission: Extract<SessionSystemPromptSubmission, `cli-${string}`>;
  /** Exact post-strip payload handed to the selected CLI transport. */
  systemPrompt: string;
};

type CliSystemPromptBackend = Pick<
  CliBackendConfig,
  "systemPromptArg" | "systemPromptFileArg" | "systemPromptFileConfigKey" | "systemPromptWhen"
>;

/** Classifies the cache placement from the prompt's explicit cache boundary. */
export function resolveCliSystemPromptCacheRegion(
  systemPrompt: string,
): SessionSystemPromptCacheRegion {
  const split = splitSystemPromptCacheBoundary(systemPrompt);
  if (!split) {
    return "outside-cache";
  }
  const hasStable = split.stablePrefix.trim().length > 0;
  const hasDynamic = split.dynamicSuffix.trim().length > 0;
  if (hasStable && hasDynamic) {
    return "mixed";
  }
  if (hasStable) {
    return "stable";
  }
  if (hasDynamic) {
    return "dynamic";
  }
  return "outside-cache";
}

/** Returns the exact system-prompt payload used by one real CLI transport. */
export function resolveCliSystemPromptPayload(params: {
  transport: CliSystemPromptTransport;
  systemPrompt: string;
}): string {
  const stripped = stripSystemPromptCacheBoundary(params.systemPrompt);
  return params.transport === "plugin" ? stripped.trim() : stripped;
}

/** Resolves a plugin/node delivery only when this request actually submits it. */
export function resolveCliSystemPromptDelivery(params: {
  transport: CliSystemPromptTransport;
  systemPrompt?: string | null;
  shouldSend: boolean;
}): CliSystemPromptDelivery | undefined {
  if (!params.shouldSend || !params.systemPrompt?.trim()) {
    return undefined;
  }
  return {
    submission: `cli-${params.transport}`,
    systemPrompt: resolveCliSystemPromptPayload({
      transport: params.transport,
      systemPrompt: params.systemPrompt,
    }),
  };
}

/**
 * Selects the process transport actually represented in argv. A prepared file
 * is not evidence of delivery until the selected argument points at it.
 */
export function resolveCliProcessSystemPromptDelivery(params: {
  backend: CliSystemPromptBackend;
  systemPrompt?: string | null;
  systemPromptFilePath?: string;
  useResume: boolean;
  sendSystemPromptOnResume?: boolean;
}): CliSystemPromptDelivery | undefined {
  const shouldSend =
    !params.useResume ||
    params.backend.systemPromptWhen === "always" ||
    params.sendSystemPromptOnResume === true;
  if (!shouldSend || !params.systemPrompt) {
    return undefined;
  }
  const usesFile =
    Boolean(params.systemPromptFilePath) &&
    Boolean(params.backend.systemPromptFileArg || params.backend.systemPromptFileConfigKey);
  const transport = usesFile ? "file" : params.backend.systemPromptArg ? "argv" : undefined;
  if (!transport) {
    return undefined;
  }
  return {
    submission: `cli-${transport}`,
    systemPrompt: resolveCliSystemPromptPayload({
      transport,
      systemPrompt: params.systemPrompt,
    }),
  };
}

/** Builds the run report at the real post-hook CLI finalize boundary. */
export function buildCliSystemPromptReport(
  params: Omit<Parameters<typeof buildSystemPromptReport>[0], "initialBoundary">,
): SessionSystemPromptReport {
  return buildSystemPromptReport({
    ...params,
    initialBoundary: {
      stage: "cli-finalize",
      cacheRegion: resolveCliSystemPromptCacheRegion(params.systemPrompt),
      submission: "none",
    },
  });
}

/** Appends one transport observation at the effective dispatch boundary. */
export function recordCliSystemPromptDispatch(params: {
  report: SessionSystemPromptReport;
  delivery: CliSystemPromptDelivery;
  generatedAt?: number;
}): SessionSystemPromptReport {
  const composition = normalizeSessionSystemPromptComposition(params.report.composition);
  // Legacy or malformed lineage remains unknown; do not synthesize history.
  if (!composition) {
    return params.report;
  }
  const generatedAt = params.generatedAt ?? Date.now();
  let cacheRegion: SessionSystemPromptCacheRegion = "unknown";
  for (let index = composition.stages.length - 1; index >= 0; index -= 1) {
    const stage = composition.stages[index];
    if (stage?.stage === "cli-finalize") {
      cacheRegion = stage.cacheRegion;
      break;
    }
  }
  let next = composition;
  if (!next.entries.some((entry) => entry.sourceId === "transport.cli.system_prompt")) {
    next = appendSystemPromptCompositionEntry(next, {
      sourceId: "transport.cli.system_prompt",
      layer: "transport",
      stage: "cli-dispatch",
      cacheRegion,
      disposition: "injected",
      generatedAt,
      chars: params.delivery.systemPrompt.length,
    });
  }
  next = appendSystemPromptCompositionStage(next, {
    stage: "cli-dispatch",
    cacheRegion,
    chars: params.delivery.systemPrompt.length,
    hash: sha256Hex(params.delivery.systemPrompt),
    scope: "cli-system-prompt",
    generatedAt,
    submission: params.delivery.submission,
  });
  return publishSystemPromptComposition(params.report, next);
}
