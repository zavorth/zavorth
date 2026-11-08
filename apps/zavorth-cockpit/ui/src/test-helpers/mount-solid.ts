import type { JSX as WebJSX } from "@solidjs/web";
import * as MountHarnessModule from "../domains/testing/SovereignMountHarness.ts";
import * as CleanupHelperModule from "./solid-cleanup.ts";

export const cleanupSolid = CleanupHelperModule.cleanupSolid;
export type MountSolidOptions = MountHarnessModule.MountSolidOptions;
export type SovereignMountedRootResult = MountHarnessModule.SovereignMountedRootResult;

export const mountSolid = (renderer: () => WebJSX.Element, options?: MountHarnessModule.MountSolidOptions) =>
  MountHarnessModule.SovereignLifecycleOrchestrator.execute(renderer, options);
