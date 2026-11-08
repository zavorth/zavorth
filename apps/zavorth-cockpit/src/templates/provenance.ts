import {
  openZavorthStateDatabase,
  type ZavorthStateDatabaseOptions,
} from "../state/zavorth-state-db.js";
import type {
  TemplatePackageRefStatus,
  PersistedTemplatePackageRef,
} from "./package-extension-provenance.js";
import { readTemplatePackageRefsInDatabase } from "./provenance-read.kernel.js";
import type { TemplatePackage } from "./types.js";

export type { PersistedTemplatePackageRef } from "./package-extension-provenance.js";

export function readTemplatePackageRefs(
  options: ZavorthStateDatabaseOptions & {
    agentId?: string;
    kind?: TemplatePackage["kind"];
    source?: TemplatePackage["source"];
    ref?: string;
    version?: string;
    integrity?: string;
    status?: TemplatePackageRefStatus;
  } = {},
): PersistedTemplatePackageRef[] {
  return readTemplatePackageRefsInDatabase(openZavorthStateDatabase(options).db, options);
}
