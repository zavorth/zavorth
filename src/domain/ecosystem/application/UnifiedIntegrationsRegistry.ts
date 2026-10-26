import fs from "fs";
import { loadGatewayYaml } from "../../../shared/config/gatewayGate.js";
import { yamlFirst } from "../../../shared/config/yamlPrecedence.js";
import os from "os";
import path from "path";
import { getCliToolsRegistry } from "../../../ai-gateway/shared/services/cli-runtime/cliToolsRegistry.js";

export type IntegrationKind = "cli-tool" | "external-agent";

export interface UnifiedIntegration {
  id: string;
  kind: IntegrationKind;
  label: string;
  configPath: string | null;
  source: "builtin" | "external";
}

function getExternalAgentProfiles(): UnifiedIntegration[] {
  const registryPath =
    loadGatewayYaml().externalAgentGatewayRegistry ||
    yamlFirst(null, process.env.ZAVORTH_EXTERNAL_AGENT_GATEWAY_REGISTRY, 'ZAVORTH_EXTERNAL_AGENT_GATEWAY_REGISTRY', 'gateway.externalAgentGatewayRegistry', (raw) => raw, '') ||
    path.join(process.cwd(), "data", "runtime", "external-agent-profiles.json");
  try {
    if (!fs.existsSync(registryPath)) return [];
    const raw = fs.readFileSync(registryPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const profiles = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as Record<string, unknown>).profiles)
        ? ((parsed as Record<string, unknown>).profiles as unknown[])
        : [];
    return profiles
      .map((entry) => {
        const record = entry as Record<string, unknown>;
        const id = String(record.id || record.profileId || "").trim();
        if (!id) return null;
        return {
          id,
          kind: "external-agent" as const,
          label: String(record.label || id),
          configPath: registryPath,
          source: "external" as const,
        };
      })
      .filter(Boolean) as UnifiedIntegration[];
  } catch {
    return [];
  }
}

function getCliToolIntegrations(): UnifiedIntegration[] {
  const registry = getCliToolsRegistry();
  const home = os.homedir();
  return Object.entries(registry).map(([toolId, definition]) => {
    const firstPath = Object.values(definition.paths)[0] as string | undefined;
    return {
      id: toolId,
      kind: "cli-tool" as const,
      label: toolId,
      configPath: firstPath ? path.join(home, firstPath) : null,
      source: "builtin" as const,
    };
  });
}

export function getUnifiedIntegrations(): UnifiedIntegration[] {
  return [...getCliToolIntegrations(), ...getExternalAgentProfiles()];
}

export function getUnifiedIntegrationById(id: string): UnifiedIntegration | null {
  return getUnifiedIntegrations().find((entry) => entry.id === id) || null;
}
