export {
  buildRandomTempFilePath,
  createTempDownloadTarget,
  resolvePreferredZavorthTmpDir,
  sanitizeTempFileName,
  withTempDownloadPath,
} from "../infra/temp-download.js";
export {
  tempWorkspaceSync,
  type TempWorkspaceOptions,
  type TempWorkspaceSync,
  withTempWorkspaceSync,
} from "@zavorth/fs-safe/temp";

export {
  tempWorkspace,
  withTempWorkspace,
  type CompatibleTempWorkspace as TempWorkspace,
} from "../infra/fs-safe-compat.js";
