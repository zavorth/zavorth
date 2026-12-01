import type {
  SessionSystemPromptReport,
} from "../../../config/sessions/session-system-prompt-report.js";
import type { PluginHookPromptBuildObservation } from "../../../plugins/hooks.js";
import {
  appendSystemPromptCompositionEntry,
  normalizeSessionSystemPromptComposition,
} from "../../system-prompt-composition.js";

/** Appends one fact per prompt-build hook observation without retaining hook text. */
export function recordHookPromptBuildProvenance(
  report: SessionSystemPromptReport | undefined,
  observations: readonly PluginHookPromptBuildObservation[],
): void {
  const composition = normalizeSessionSystemPromptComposition(report?.composition);
  if (!report || !composition) {
    return;
  }
  let next = composition;
  for (const observation of observations) {
    next = appendSystemPromptCompositionEntry(next, {
      sourceId: observation.sourceId,
      layer: "hook",
      stage: "prompt-build",
      cacheRegion: observation.cacheRegion,
      disposition: observation.disposition,
      generatedAt: observation.generatedAt,
      chars: observation.chars,
      ...(observation.conflict === undefined ? {} : { conflict: observation.conflict }),
    });
  }
  report.composition = next;
}
