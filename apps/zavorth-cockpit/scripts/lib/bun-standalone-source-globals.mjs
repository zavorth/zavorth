/** Type-only runtime bridge for original TypeScript compiled into the standalone image. */
export function createStandaloneSourceGlobals() {
  return `import type { Dirent, PathLike, Stats } from "node:fs";
import type { createRequire } from "node:module";

type StandaloneImageScope = {
  rootDir: string;
  relativePath: string;
  rootRealPath?: string;
};
type StandaloneImageEntry = {
  ok: true;
  path: string;
  rootRealPath: string;
  exists: true;
};
type StandaloneImageFile = {
  ok: true;
  path: string;
  rootRealPath: string;
  contents: Buffer;
  hash: string;
  signature: { size: number; mtimeMs: number; ctimeMs: number };
};
type StandaloneFileScope = {
  rootPath: string;
  rootRealPath?: string;
} & ({ filePath: string; absolutePath?: string } | { absolutePath: string; filePath?: string });
type StandaloneOperationArtifact = {
  rootDir: string;
  hasSource(source: string): boolean;
  resolve(source: string, rejectHardlinks?: boolean): string;
  prepareModule(filename: string): string[];
  linkHost(hostRoot: string): void;
  dispose(): void;
  disposeAsync(): Promise<void>;
};
type StandaloneNativeRequire = {
  (parent: string, specifier: string): unknown;
  resolve(parent: string, ...args: Parameters<NodeJS.RequireResolve>): string;
};

declare global {
  var __zavorthStandaloneRootUrl: string;
  var __zavorthStandaloneUnrenderedModuleUrl: (marker: string) => string;
  var __zavorthStandaloneExternalModulePath: (pathname: string) => string | undefined;
  var __zavorthStandaloneExternalModuleResolution: (pathname: string) => { path: string; namespace: string };
  var __zavorthStandaloneEmbeddedPath: (pathname: string) => string | undefined;
  var __zavorthStandaloneOriginalPath: (filename: string) => string;
  var __zavorthStandaloneResolve: (parent: string, specifier: string, from?: string) => string;
  var __zavorthStandaloneImport: <T>(
    parent: string,
    specifier: string,
    options: ImportCallOptions | undefined,
    original: () => Promise<T>,
  ) => Promise<T>;
  var __zavorthStandaloneCreateRequire: (
    create: typeof createRequire,
    ...args: Parameters<typeof createRequire>
  ) => ReturnType<typeof createRequire>;
  var __zavorthStandaloneNativePath: (relative: string) => string;
  var __zavorthStandaloneNativeResolve: (parent: string, specifier: unknown) => string | undefined;
  var __zavorthStandaloneNativeResolvePaths: (parent: string, specifier: unknown) => string[] | undefined;
  var __zavorthStandaloneNativeRequire: StandaloneNativeRequire;

  var __zavorthStandaloneImageStat: (filename: PathLike, lstat?: boolean) => Stats | undefined;
  var __zavorthStandaloneImageLstat: (filename: PathLike) => Stats | undefined;
  var __zavorthStandaloneImageExists: (filename: PathLike) => boolean | undefined;
  var __zavorthStandaloneImageRealpath: (filename: PathLike) => string | undefined;
  var __zavorthStandaloneImageDirectory: (directory: string, read: () => Dirent[]) => Dirent[];
  var __zavorthStandaloneImageCheck: <T extends StandaloneImageScope>(params: T) => StandaloneImageEntry | undefined;
  var __zavorthStandaloneImageRead: <T extends StandaloneImageScope>(params: T) => StandaloneImageFile | undefined;
  var __zavorthStandaloneModuleOpen: <T extends StandaloneFileScope>(params: T) => StandaloneImageEntry | undefined;
  var __zavorthStandaloneHookEntry: <T extends { rootPath: string; absolutePath: string; source: string }>(params: T) => { ok: true; path: string } | undefined;
  var __zavorthStandaloneSqliteWorkerModule: (sourceUrl: URL) => { modulePath: string; moduleUrl: string } | undefined;
  var __zavorthStandaloneDoctorHash: (filename: string) => string | undefined;

  var __zavorthStandaloneLoadPluginModule: (target: string) => { moduleExport: unknown } | undefined;
  var __zavorthStandaloneCaptureOperationArtifact: (
    capture: (rootDir: string, selected?: string | readonly string[]) => StandaloneOperationArtifact,
    rootDir: string,
    selected?: string | readonly string[],
  ) => StandaloneOperationArtifact;
  var __zavorthStandaloneFingerprintArtifact: <T extends { origin: string; rootDir: string; source?: string; sourcePreferred?: boolean }>(record: T) => string | undefined;
}
`;
}
