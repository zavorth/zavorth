import { asOptionalRecord as record } from "@zavorth/normalization-core/record-coerce";
import type { ToolProfileId } from "../agents/tool-policy-shared.js";
import { FsSafeError, root as fsSafeRoot } from "../infra/fs-safe.js";
import { decodeUtf8Input } from "../infra/utf8-input.js";
import { isSafeTemplateRelativePath } from "./schema-portability.js";
import {
  parseTemplateZavorthProfile,
  parseLegacyLocalUpdateTemplateZavorthProfile,
} from "./schema.js";
import {
  materializeTemplateToolProfile,
  resolveTemplateToolProfileSnapshot,
} from "./tool-profile-consent.js";
import type { TemplateDiagnostic, TemplateZavorthProfile } from "./types.js";
import { parseTemplateYaml } from "./yaml-document.js";

const MAX_PROFILE_BYTES = 256 * 1024;
const TEMPLATE_PROFILE_PATH = "profiles/zavorth.yml";
const LEGACY_PROFILE_POINTER_KEY = "zavorth.config";
const LEGACY_PROFILE_POINTER_PATH = "$.metadata.zavorth.config";
const CONVENTIONAL_PROFILE_PATH = "$.profiles.zavorth";

function diagnostic(code: string, message: string, path = "$"): TemplateDiagnostic {
  return { level: "error", code, phase: "parse", path, message };
}

function warning(code: string, message: string, path: string): TemplateDiagnostic {
  return { level: "warning", code, phase: "parse", path, message };
}

function isToolProfileId(value: string): value is ToolProfileId {
  return resolveTemplateToolProfileSnapshot({ profile: value }) !== undefined;
}

function migrateLegacyDynamicToolProfile(
  value: unknown,
  parseProfile: typeof parseTemplateZavorthProfile,
): unknown {
  const profile = record(value);
  const agent = record(profile?.agent);
  const tools = record(agent?.tools);
  const toolProfile = tools?.profile;
  if (
    !profile ||
    !agent ||
    !tools ||
    typeof toolProfile !== "string" ||
    !isToolProfileId(toolProfile) ||
    tools.allow !== undefined
  ) {
    return value;
  }
  if (toolProfile === "full") {
    return value;
  }
  const validationProbe = parseProfile({
    ...profile,
    agent: {
      ...agent,
      tools: {
        ...tools,
        profile: "minimal",
      },
    },
  });
  if (!validationProbe.ok) {
    return value;
  }
  const validatedTools = validationProbe.profile.agent.tools;
  if (!validatedTools) {
    return value;
  }
  const selection = {
    ...validatedTools,
    profile: toolProfile,
  };
  const migrated = materializeTemplateToolProfile(
    { tools: selection },
    { allowLegacyDynamicProfile: true },
  );
  return {
    ...profile,
    agent: {
      ...agent,
      tools: migrated.tools,
    },
  };
}

/**
 * Resolves the Zavorth profile for a package.
 *
 * `profiles/zavorth.yml` is the conventional location. The retired
 * `metadata.zavorth.config` pointer is still read for compatibility with
 * packages published against the released contract; it reports a deprecation
 * warning instead of failing, and only errors when it is malformed or conflicts
 * with a conventional profile.
 */
export async function readTemplateZavorthProfile(params: {
  packageRoot: string;
  metadata?: Record<string, string>;
  allowLegacyDynamicToolProfile?: boolean;
  allowLegacyLocalUpdateHostSettings?: boolean;
}): Promise<
  | {
      ok: true;
      profile?: TemplateZavorthProfile;
      raw?: Buffer;
      path?: string;
      diagnostics?: TemplateDiagnostic[];
    }
  | { ok: false; diagnostics: TemplateDiagnostic[] }
> {
  const packageFiles = await fsSafeRoot(params.packageRoot);
  const conventionalExists = await packageFiles.exists(TEMPLATE_PROFILE_PATH);
  const legacyPointer = params.metadata?.[LEGACY_PROFILE_POINTER_KEY];
  const diagnostics: TemplateDiagnostic[] = [];
  let declaredPath = TEMPLATE_PROFILE_PATH;
  let diagnosticPath = CONVENTIONAL_PROFILE_PATH;

  if (legacyPointer !== undefined) {
    if (
      legacyPointer.includes("\\") ||
      !isSafeTemplateRelativePath(legacyPointer) ||
      !/\.ya?ml$/i.test(legacyPointer)
    ) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            "invalid_zavorth_profile_path",
            `metadata.${LEGACY_PROFILE_POINTER_KEY} must reference a forward-slash package-relative .yml or .yaml file.`,
            LEGACY_PROFILE_POINTER_PATH,
          ),
        ],
      };
    }
    if (conventionalExists && legacyPointer !== TEMPLATE_PROFILE_PATH) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            "conflicting_zavorth_profile_pointer",
            `metadata.${LEGACY_PROFILE_POINTER_KEY} references ${legacyPointer} while ${TEMPLATE_PROFILE_PATH} also exists; keep only ${TEMPLATE_PROFILE_PATH}.`,
            LEGACY_PROFILE_POINTER_PATH,
          ),
        ],
      };
    }
    declaredPath = legacyPointer;
    diagnosticPath = LEGACY_PROFILE_POINTER_PATH;
    diagnostics.push(
      warning(
        "deprecated_zavorth_profile_pointer",
        `metadata.${LEGACY_PROFILE_POINTER_KEY} is deprecated; move the profile to ${TEMPLATE_PROFILE_PATH} and remove the metadata entry.`,
        LEGACY_PROFILE_POINTER_PATH,
      ),
    );
  } else if (!conventionalExists) {
    return { ok: true };
  }

  let raw: Buffer;
  let text: string;
  try {
    const read = await packageFiles.read(declaredPath, {
      hardlinks: "reject",
      maxBytes: MAX_PROFILE_BYTES,
      symlinks: "reject",
    });
    raw = read.buffer;
    text = decodeUtf8Input(raw, declaredPath);
  } catch (error) {
    const unsafe =
      error instanceof FsSafeError &&
      (error.code === "hardlink" || error.code === "symlink" || error.code === "path-mismatch");
    const tooLarge = error instanceof FsSafeError && error.code === "too-large";
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          unsafe
            ? "zavorth_profile_unsafe"
            : tooLarge
              ? "zavorth_profile_too_large"
              : "zavorth_profile_read_failed",
          unsafe
            ? "The Zavorth profile must be a regular, non-symlinked, non-hardlinked file."
            : tooLarge
              ? `The Zavorth profile exceeds ${MAX_PROFILE_BYTES} bytes.`
              : `Could not read ${declaredPath}: ${(error as Error).message}`,
          diagnosticPath,
        ),
      ],
    };
  }

  const yaml = parseTemplateYaml(
    text.startsWith("\uFEFF") ? text.slice(1) : text,
    declaredPath,
    "profile",
  );
  if (!yaml.ok) {
    return yaml;
  }
  const parseProfile = params.allowLegacyLocalUpdateHostSettings
    ? parseLegacyLocalUpdateTemplateZavorthProfile
    : parseTemplateZavorthProfile;
  const migration = params.allowLegacyDynamicToolProfile
    ? migrateLegacyDynamicToolProfile(yaml.value, parseProfile)
    : yaml.value;
  const parsed = parseProfile(migration);
  if (!parsed.ok) {
    // Only the released host-field shape gets migration guidance; other schema errors stay exact.
    const legacy = params.allowLegacyLocalUpdateHostSettings
      ? undefined
      : parseLegacyLocalUpdateTemplateZavorthProfile(migration);
    if (legacy?.ok) {
      const legacyFields = legacy.diagnostics
        .filter(
          (entry) =>
            entry.code === "legacy_zavorth_model_ignored" ||
            entry.code === "legacy_zavorth_subagents_ignored",
        )
        .map((entry) => entry.path.slice(2));
      if (legacyFields.length > 0) {
        return {
          ok: false,
          diagnostics: [
            {
              level: "error",
              code: "legacy_zavorth_profile_requires_conversion",
              phase: "schema",
              path: `${diagnosticPath}.agent`,
              message: `Released-v1 Zavorth profile contains ${legacyFields.join(" and ")}. Copy the package and remove these fields from ${declaredPath}; configure model and delegation on the host, then run templates add --dry-run for a fresh consent plan.`,
            },
          ],
        };
      }
    }
    return {
      ok: false,
      diagnostics: parsed.diagnostics.map((entry) => ({
        ...entry,
        path: `${diagnosticPath}${entry.path.slice(1)}`,
      })),
    };
  }
  const profileDiagnostics = parsed.diagnostics.map((entry) => ({
    ...entry,
    path: `${diagnosticPath}${entry.path.slice(1)}`,
  }));
  const allDiagnostics = [...diagnostics, ...profileDiagnostics];
  return {
    ok: true,
    profile: parsed.profile,
    raw,
    path: declaredPath,
    ...(allDiagnostics.length > 0 ? { diagnostics: allDiagnostics } : {}),
  };
}
