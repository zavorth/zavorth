import type { JSX } from "@solidjs/web";
import {
  SovereignLifecycleOrchestrator,
  type MountSolidOptions,
  type SovereignMountedRootResult,
} from "../domains/testing/SovereignMountHarness.ts";

export { cleanupSolid } from "./solid-cleanup.ts";
export type { MountSolidOptions, SovereignMountedRootResult };

export const mountSolid = (ui: () => JSX.Element, opts?: MountSolidOptions) =>
  SovereignLifecycleOrchestrator.execute(ui, opts);
