import { sanitizeTerminalText } from "../../packages/terminal-core/src/safe-text.js";
import { formatTerminalLink } from "../../packages/terminal-core/src/terminal-link.js";
import { resolveZavorthHubBaseUrl } from "../infra/zavorthhub-client.js";
import { encodeZavorthHubPackagePath, formatZavorthHubReleaseLabel } from "../infra/zavorthhub-display.js";
import type {
  ZavorthHubPackageCompatibility,
  ZavorthHubPackageDetail,
} from "../infra/zavorthhub-packages.js";
import type { PluginInstallLogger as BasePluginInstallLogger } from "./install-types.js";

export type PluginInstallLogger = BasePluginInstallLogger & {
  terminalLinks?: boolean;
};

export function formatZavorthHubSpecifier(params: { name: string; version?: string }): string {
  return `zavorthhub:${params.name}${params.version ? `@${params.version}` : ""}`;
}

function resolveZavorthHubPluginUrl(params: { baseUrl?: string; packageName: string }): string {
  return `${resolveZavorthHubBaseUrl(params.baseUrl)}/plugins/${encodeZavorthHubPackagePath(params.packageName)}`;
}

export { formatZavorthHubReleaseLabel };

export function logZavorthHubPackageSummary(params: {
  detail: ZavorthHubPackageDetail;
  version: string;
  compatibility?: ZavorthHubPackageCompatibility | null;
  baseUrl?: string;
  logger?: PluginInstallLogger;
}) {
  const pkg = params.detail.package;
  if (!pkg) {
    return;
  }
  const familyLabel = pkg.family === "code-plugin" ? "plugin" : pkg.family;
  const compatibilityParts = [
    params.compatibility?.pluginApiRange
      ? `pluginApi ${params.compatibility.pluginApiRange}`
      : null,
    params.compatibility?.minGatewayVersion
      ? `minGateway ${params.compatibility.minGatewayVersion}`
      : null,
  ].filter(Boolean);
  const pluginUrl = sanitizeTerminalText(
    resolveZavorthHubPluginUrl({ baseUrl: params.baseUrl, packageName: pkg.name }),
  );
  params.logger?.info?.(
    [
      `  ${"Package".padEnd(9)} ${formatZavorthHubReleaseLabel(pkg.name, params.version)}`,
      `  ${"Type".padEnd(9)} ${familyLabel}`,
      compatibilityParts.length > 0
        ? `  ${"Requires".padEnd(9)} ${compatibilityParts.join(" · ")}`
        : null,
      `  ${"ZavorthHub".padEnd(9)} ${formatTerminalLink("view plugin", pluginUrl, {
        fallback: pluginUrl,
        ...(params.logger?.terminalLinks !== undefined
          ? { force: params.logger.terminalLinks }
          : {}),
      })}`,
    ]
      .filter((line) => line !== null)
      .join("\n"),
  );
}
