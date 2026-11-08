import { readStringValue } from "@zavorth/normalization-core/string-coerce";
import { normalizeCsvOrLooseStringList } from "@zavorth/normalization-core/string-normalization";
import {
  applyZavorthManifestInstallCommonFields,
  parseZavorthManifestInstallBase,
  resolveZavorthManifestBlock,
  resolveZavorthManifestInstall,
  resolveZavorthManifestOs,
  resolveZavorthManifestRequires,
} from "../shared/frontmatter.js";
import type {
  ZavorthHookMetadata,
  HookEntry,
  HookInstallSpec,
  ParsedHookFrontmatter,
} from "./types.js";

export { parseFrontmatterBlock as parseHookFrontmatter } from "../../packages/markdown-core/src/frontmatter.js";

function parseInstallSpec(input: unknown): HookInstallSpec | undefined {
  const parsed = parseZavorthManifestInstallBase(input, ["bundled", "npm", "git"]);
  if (!parsed) {
    return undefined;
  }
  const { raw } = parsed;
  const spec = applyZavorthManifestInstallCommonFields<HookInstallSpec>(
    {
      kind: parsed.kind as HookInstallSpec["kind"],
    },
    parsed,
  );
  if (typeof raw.package === "string") {
    spec.package = raw.package;
  }
  if (typeof raw.repository === "string") {
    spec.repository = raw.repository;
  }

  return spec;
}

export function resolveHookManifestMetadata(
  frontmatter: ParsedHookFrontmatter,
): ZavorthHookMetadata | undefined {
  const metadataObj = resolveZavorthManifestBlock({ frontmatter });
  if (!metadataObj) {
    return undefined;
  }
  const requires = resolveZavorthManifestRequires(metadataObj);
  const install = resolveZavorthManifestInstall(metadataObj, parseInstallSpec);
  const osRaw = resolveZavorthManifestOs(metadataObj);
  return {
    always: typeof metadataObj.always === "boolean" ? metadataObj.always : undefined,
    emoji: readStringValue(metadataObj.emoji),
    homepage: readStringValue(metadataObj.homepage),
    hookKey: readStringValue(metadataObj.hookKey),
    export: readStringValue(metadataObj.export),
    os: osRaw.length > 0 ? osRaw : undefined,
    events: normalizeCsvOrLooseStringList(metadataObj.events),
    requires,
    install: install.length > 0 ? install : undefined,
  };
}

export function resolveHookKey(hookName: string, entry?: Pick<HookEntry, "metadata">): string {
  return entry?.metadata?.hookKey ?? hookName;
}
