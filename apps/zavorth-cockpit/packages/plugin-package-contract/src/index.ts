// External code plugin package.json compatibility and validation contracts.
import { isRecord } from "../../normalization-core/src/record-coerce.js";
import { normalizeOptionalString } from "../../normalization-core/src/string-coerce.js";

/** JSON object shape accepted by package contract helpers. */
export type JsonObject = Record<string, unknown>;

/** Compatibility metadata extracted from an external plugin package. */
export type ExternalPluginCompatibility = {
  pluginApiRange?: string;
  builtWithZavorthVersion?: string;
  pluginSdkVersion?: string;
  minGatewayVersion?: string;
};

/** One validation issue for an external plugin package. */
export type ExternalPluginValidationIssue = {
  fieldPath: string;
  message: string;
};

/** Validation result plus any normalized compatibility metadata. */
export type ExternalCodePluginValidationResult = {
  compatibility?: ExternalPluginCompatibility;
  issues: ExternalPluginValidationIssue[];
};

/** Required package.json field paths for external code plugin packages. */
export const EXTERNAL_CODE_PLUGIN_REQUIRED_FIELD_PATHS = [
  "zavorth.compat.pluginApi",
  "zavorth.build.zavorthVersion",
] as const;

export {
  MAX_PLUGIN_RECOMMENDED_PROMPTS,
  MAX_PLUGIN_RECOMMENDED_PROMPT_LENGTH,
  validatePluginRecommendedPrompts,
} from "./recommended-prompts.js";
export { PLUGIN_CATEGORY_SLUGS, validatePluginCategories } from "./categories.js";
export type { PluginCategorySlug, PluginCategoriesValidationResult } from "./categories.js";

/** Read Zavorth package.json blocks without trusting caller input shape. */
function readZavorthBlock(packageJson: unknown) {
  const root = isRecord(packageJson) ? packageJson : undefined;
  const zavorth = isRecord(root?.zavorth) ? root.zavorth : undefined;
  const compat = isRecord(zavorth?.compat) ? zavorth.compat : undefined;
  const build = isRecord(zavorth?.build) ? zavorth.build : undefined;
  const install = isRecord(zavorth?.install) ? zavorth.install : undefined;
  return { root, zavorth, compat, build, install };
}

/** Normalize compatibility metadata from an external plugin package.json. */
export function normalizeExternalPluginCompatibility(
  packageJson: unknown,
): ExternalPluginCompatibility | undefined {
  const { root, compat, build, install } = readZavorthBlock(packageJson);
  const version = normalizeOptionalString(root?.version);
  const minHostVersion = normalizeOptionalString(install?.minHostVersion);
  const compatibility: ExternalPluginCompatibility = {};

  const fields = [
    ["pluginApiRange", normalizeOptionalString(compat?.pluginApi)],
    ["minGatewayVersion", normalizeOptionalString(compat?.minGatewayVersion) ?? minHostVersion],
    ["builtWithZavorthVersion", normalizeOptionalString(build?.zavorthVersion) ?? version],
    ["pluginSdkVersion", normalizeOptionalString(build?.pluginSdkVersion)],
  ] as const;
  for (const [key, value] of fields) {
    if (value) {
      compatibility[key] = value;
    }
  }

  return Object.keys(compatibility).length > 0 ? compatibility : undefined;
}

/** List missing required field paths for an external code plugin package.json. */
export function listMissingExternalCodePluginFieldPaths(packageJson: unknown): string[] {
  const { compat, build } = readZavorthBlock(packageJson);
  const missing: string[] = [];
  if (!normalizeOptionalString(compat?.pluginApi)) {
    missing.push("zavorth.compat.pluginApi");
  }
  if (!normalizeOptionalString(build?.zavorthVersion)) {
    missing.push("zavorth.build.zavorthVersion");
  }
  return missing;
}

/** Validate an external code plugin package.json against required compatibility fields. */
export function validateExternalCodePluginPackageJson(
  packageJson: unknown,
): ExternalCodePluginValidationResult {
  const issues = listMissingExternalCodePluginFieldPaths(packageJson).map((fieldPath) => ({
    fieldPath,
    message: `${fieldPath} is required for external code plugin packages.`,
  }));
  return {
    compatibility: normalizeExternalPluginCompatibility(packageJson),
    issues,
  };
}
