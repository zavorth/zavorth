import { redactSensitiveUrl } from "@zavorth/net-policy/redact-sensitive-url";
import { isRecord } from "@zavorth/normalization-core/record-coerce";
import { truncateUtf16Safe } from "@zavorth/normalization-core/utf16-slice";
import {
  validatePluginUiCapabilities,
  type PluginUiCapability,
} from "../../packages/gateway-protocol/src/plugin-ui-capabilities.js";
import type { PluginDiscoveryDetail } from "../../packages/gateway-protocol/src/schema/plugins.js";
import {
  validatePluginRecommendedPrompts,
  type ExternalPluginCompatibility,
} from "../../packages/plugin-package-contract/src/index.js";
import {
  readZavorthHubNonEmptyStringFields,
  readZavorthHubStringArrayField,
  readZavorthHubStringField,
  readRequiredZavorthHubStringArrayField,
  readRequiredZavorthHubStringField,
} from "./zavorthhub-client.js";

export type ZavorthHubPluginCapabilities = {
  contracts?: Record<string, string[]>;
  providers?: string[];
  channels?: string[];
  uiCapabilities?: PluginUiCapability[];
  recommendedPrompts?: string[];
};

export function parseZavorthHubPluginCapabilities(
  summary: Record<string, unknown>,
): ZavorthHubPluginCapabilities {
  const result: ZavorthHubPluginCapabilities = {};
  const prompts = validatePluginRecommendedPrompts(summary.recommendedPrompts);
  if (prompts.ok && prompts.recommendedPrompts !== undefined) {
    result.recommendedPrompts = prompts.recommendedPrompts;
  }
  const ui = validatePluginUiCapabilities(summary.uiCapabilities);
  // Older readers ignored this advisory field; invalid UI metadata must not hide the package.
  if (ui.ok && ui.capabilities !== undefined) {
    result.uiCapabilities = ui.capabilities;
  }
  for (const field of ["providers", "channels"] as const) {
    const names = readZavorthHubStringArrayField(summary, field, "plugin manifest summary");
    if (names) {
      result[field] = names;
    }
  }
  if (summary.contracts != null) {
    if (!isRecord(summary.contracts)) {
      throw new Error(
        "Malformed ZavorthHub plugin manifest summary: expected contracts to be an object.",
      );
    }
    const contracts = summary.contracts;
    result.contracts = Object.fromEntries(
      Object.keys(contracts)
        .toSorted()
        .map((family) => [
          family,
          readRequiredZavorthHubStringArrayField(contracts, family, "plugin contracts"),
        ]),
    );
  }
  return result;
}

export type ZavorthHubPluginCompatibility = ExternalPluginCompatibility;

export function parseZavorthHubPluginCompatibility(
  value: Record<string, unknown> | undefined,
  context: string,
): ZavorthHubPluginCompatibility | undefined {
  if (!value) {
    return undefined;
  }
  const compatibility = readZavorthHubNonEmptyStringFields(
    value,
    ["pluginApiRange", "builtWithZavorthVersion", "pluginSdkVersion", "minGatewayVersion"],
    context,
  );
  return Object.keys(compatibility).length > 0 ? compatibility : undefined;
}

export function parseZavorthHubPluginMcpServer(
  entry: unknown,
  index: number,
): NonNullable<PluginDiscoveryDetail["mcpServerDetails"]>[number] {
  const context = `plugin MCP server ${index}`;
  if (!isRecord(entry)) {
    throw new Error(`Malformed ZavorthHub ${context}: expected an object.`);
  }
  const name = readRequiredZavorthHubStringField(entry, "name", context);
  const rawUrl = readZavorthHubStringField(entry, "url", context);
  const scope = readZavorthHubStringField(entry, "scope", context);
  const setup = readZavorthHubStringField(entry, "setup", context);
  let url: string | undefined;
  let endpointRedacted = entry.endpointRedacted === true;
  if (rawUrl && !endpointRedacted) {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.replace(/\.$/u, "");
      // Public manifest metadata never exposes private endpoints or credential URLs.
      // The URL is display-only; any future network use still needs its own SSRF checks.
      if (
        rawUrl.length <= 2048 &&
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        !parsed.hash &&
        !parsed.port &&
        host.includes(".") &&
        !/^[\d.]+$/u.test(host) &&
        !host.includes(":") &&
        !/(?:^|\.)(?:localhost|local|internal|test|invalid)$/u.test(host) &&
        redactSensitiveUrl(rawUrl) === rawUrl
      ) {
        url = rawUrl;
      }
    } catch {
      // Malformed external endpoints are withheld without hiding the server's other metadata.
    }
    endpointRedacted = !url;
  }
  return {
    name,
    ...(url ? { url } : {}),
    ...(entry.transport === "streamable-http" ||
    entry.transport === "sse" ||
    entry.transport === "stdio"
      ? { transport: entry.transport }
      : {}),
    ...(entry.auth === "oauth" || entry.auth === "api-key" || entry.auth === "none"
      ? { auth: entry.auth }
      : {}),
    ...(scope ? { scope: truncateUtf16Safe(scope, 1000) } : {}),
    ...(setup ? { setup: truncateUtf16Safe(setup, 2000) } : {}),
    ...(endpointRedacted ? { endpointRedacted } : {}),
  };
}
