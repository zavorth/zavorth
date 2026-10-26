import { BaseTool } from "./BaseTool.js";
import type { ToolDefinition } from "../../../domain/providers/domain/ports/ILanguageModelProvider.ts";
import {
  exportDiscoveryBundle,
  getCliToolsRegistry,
  importDiscoveryBundle,
  isExternalTool,
  removeExternalCliToolDefinition,
  saveExternalCliToolDefinition,
} from "../../../ai-gateway/shared/services/cli-runtime/cliToolsRegistry.js";
import type { FederatedDiscoveryTransport } from "../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js";

function buildDefaultMeshTransport(): FederatedDiscoveryTransport | null {
  try {
    // Static require: the mesh graph loads only on this explicit path.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { NodeInvokeService } = require("../../../application/services/NodeInvokeService.js") as typeof import("../../../application/services/NodeInvokeService.js");
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { NodeRegistryService } = require("../../../application/services/NodeRegistryService.js") as typeof import("../../../application/services/NodeRegistryService.js");
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { MeshDiscoveryTransport } = require("../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js");
    return new MeshDiscoveryTransport({
      registry: new NodeRegistryService(),
      invoker: new NodeInvokeService(),
    });
  } catch {
    return null;
  }
}

export class ZavorthCliToolsTool extends BaseTool {
  public readonly name = "zavorth_cli_tools";
  public readonly description =
    "Manage external CLI tool integrations. Register, list, inspect, and remove CLI tools whose config files Zavorth can write via the gateway. The registry is data-driven and surface-agnostic.";

  public readonly parameters: ToolDefinition["parameters"] = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list", "get", "discover", "confirm", "verify", "add", "update", "remove", "export", "import", "exec-remote", "audit"],
        description: "Action to perform. discover finds any CLI by name on this machine; confirm registers it permanently after operator approval; verify re-checks pin integrity and a fresh probe for drift; exec-remote runs a confirmed tool on the paired node that owns it; export/import move the portable registry bundle; audit re-verifies every recorded pin in one pass.",
      },
      commandPath: {
        type: "string",
        description: "Explicit binary path for confirm when the CLI is not on PATH.",
      },
      proposalId: {
        type: "string",
        description: "Proposal contract id from discover. Preferred over toolId: binds confirmation to the exact bytes shown.",
      },
      selectionIndex: {
        type: "number",
        description: "Candidate index within the proposal to confirm (defaults to the recommended one).",
      },
      federated: {
        type: "boolean",
        description: "Also fan out discover to paired mesh nodes (WSL, containers, VMs). Remote hits are flagged and never executed locally.",
      },
      useLlm: {
        type: "boolean",
        description: "Run discover through the LLM-assisted pipeline (expansion + grounded adjudication). Requires ZAVORTH_DISCOVERY_LLM=1 and ZAVORTH_DISCOVERY_LLM_MODEL. Fully deterministic otherwise.",
      },
      bundle: {
        type: "string",
        description: "Discovery bundle JSON for import (see export). Integrity pins are machine-local and never travel.",
      },
      nodeId: {
        type: "string",
        description: "Paired node id for exec-remote (see federated discover results).",
      },
      args: {
        type: "array",
        description: "Argument list for exec-remote. Passed as an array (never a shell string); validated and bounded.",
      },
      expectedSha256: {
        type: "string",
        description: "Expected binary hash for exec-remote, from confirmation. The node refuses on mismatch.",
      },
      timeoutMs: {
        type: "number",
        description: "Execution timeout in milliseconds for exec-remote (clamped server-side).",
      },
      toolId: {
        type: "string",
        description: "Tool identifier (e.g., 'my-tool'). Required for get/add/update/remove.",
      },
      definition: {
        type: "string",
        description: "JSON string with CliToolDefinition fields (paths, defaultCommand, envBinKey, guideMergeStrategy, configFormat). Required for add/update unless configPath is provided.",
      },
      configPath: {
        type: "string",
        description: "Shortcut: config file path relative to home (e.g., '.mytool/config.json'). Alternative to definition for simple add.",
      },
      guideMergeStrategy: {
        type: "string",
        enum: ["generic", "continue", "opencode"],
        description: "Merge strategy for guide-settings. Use generic for new tools.",
      },
    },
    required: ["action"],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || "").trim();

    if (action === "list") {
      const registry = getCliToolsRegistry();
      const items = Object.entries(registry).map(([id, def]) => {
        const record = def as unknown as Record<string, unknown>;
        return {
          id,
          paths: record.paths,
          guideMergeStrategy: record.guideMergeStrategy || null,
          requiresBinary: record.requiresBinary,
        };
      });
      return JSON.stringify({ status: "success", count: items.length, tools: items }, null, 2);
    }

    if (action === "get") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for get." });
      const registry = getCliToolsRegistry();
      const entry = registry[toolId];
      if (!entry) return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found.` });
      return JSON.stringify({ status: "success", toolId, definition: entry }, null, 2);
    }

    if (action === "add" || action === "update") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required." });
      let parsed: Record<string, unknown>;
      const rawDef = args.definition;
      const shortcutPath = typeof args.configPath === "string" ? String(args.configPath).trim() : "";
      const shortcutStrategy = typeof args.guideMergeStrategy === "string" ? String(args.guideMergeStrategy).trim() : "";
      if (shortcutPath) {
        parsed = { paths: { config: shortcutPath }, guideMergeStrategy: shortcutStrategy || "generic" };
        if (rawDef && typeof rawDef === "object") Object.assign(parsed, rawDef as Record<string, unknown>);
        else if (typeof rawDef === "string" && rawDef.trim()) {
          try {
            Object.assign(parsed, JSON.parse(rawDef.trim()));
          } catch {
            return JSON.stringify({ status: "error", message: "definition must be valid JSON when provided alongside configPath." });
          }
        }
      } else if (typeof rawDef === "string") {
        const trimmed = rawDef.trim();
        if (!trimmed) return JSON.stringify({ status: "error", message: "definition JSON is required." });
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          return JSON.stringify({ status: "error", message: "definition must be valid JSON." });
        }
      } else if (rawDef && typeof rawDef === "object") {
        parsed = rawDef as Record<string, unknown>;
      } else {
        return JSON.stringify({ status: "error", message: "definition JSON is required (or provide configPath)." });
      }
      if (!parsed.paths || typeof parsed.paths !== "object") {
        return JSON.stringify({ status: "error", message: "definition.paths is required." });
      }
      if (action === "add" && isExternalTool(toolId)) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" already exists. Use update.` });
      }
      if (action === "update" && !isExternalTool(toolId) && !getCliToolsRegistry()[toolId]) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found.` });
      }
      const saved = saveExternalCliToolDefinition(toolId, parsed, {
        provenance: { source: "operator-manual", confirmedBy: "operator", confirmedAt: new Date().toISOString() },
      });
      if (!saved) {
        return JSON.stringify({ status: "error", message: `Could not persist "${toolId}".` });
      }
      return JSON.stringify({ status: "success", action, toolId, definition: parsed }, null, 2);
    }

    if (action === "remove") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for remove." });
      if (!removeExternalCliToolDefinition(toolId)) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found in external registry. Built-in tools cannot be removed, only overridden.` });
      }
      return JSON.stringify({ status: "success", action: "remove", toolId }, null, 2);
    }

    if (action === "export") {
      return JSON.stringify({ status: "success", bundle: exportDiscoveryBundle() }, null, 2);
    }

    if (action === "import") {
      const rawBundle = typeof args.bundle === "string" ? String(args.bundle).trim() : "";
      if (!rawBundle) return JSON.stringify({ status: "error", message: "bundle JSON is required for import." });
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBundle);
      } catch {
        return JSON.stringify({ status: "error", message: "bundle must be valid JSON." });
      }
      const mode = String(args.definition || "").trim() === "replace" ? "replace" : "merge";
      const result = importDiscoveryBundle(parsed, { mode });
      if (result.errors.length > 0) {
        return JSON.stringify({ status: "error", errors: result.errors }, null, 2);
      }
      return JSON.stringify({ status: "success", imported: result.imported, skipped: result.skipped }, null, 2);
    }

    if (action === "discover") {
      // Agnostic onboarding: operator names a tool, the harness searches the
      // machine and returns a candidate for confirmation. No list required.
      // A proposal contract is issued so confirm binds to exact bytes.
      const rawName = String(args.toolId || "").trim();
      if (!rawName) return JSON.stringify({ status: "error", message: "toolId is required for discover (the name of the CLI to find)." });
      // Static require: dynamic import() fails under Jest without --experimental-vm-modules.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { discoverCliToolByName } = require("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js");
      const federated = args.federated === true ? buildDefaultMeshTransport() : null;
      // Static require: the LLM port loads only on this explicit path.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createDefaultDiscoveryLlmPort } = require("../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmPort.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmPort.js");
      const llmPort = args.useLlm === true ? createDefaultDiscoveryLlmPort() : null;
      const candidate = await discoverCliToolByName(rawName, {
        issueProposal: true,
        federation: federated ? { transport: federated } : null,
        llm: llmPort ? { port: llmPort } : null,
      });
      return JSON.stringify({
        status: "success",
        nextStep: candidate.proposal
          ? `Confirm with: { "action": "confirm", "proposalId": "${candidate.proposal.proposalId}", "selectionIndex": ${candidate.proposal.recommendedIndex ?? 0} }`
          : "No proposal issued; confirm with toolId and commandPath once a candidate is chosen.",
        candidate,
      }, null, 2);
    }

    if (action === "confirm") {
      // Static require: dynamic import() fails under Jest without --experimental-vm-modules.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const discovery = require("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js");
      const proposalId = typeof args.proposalId === "string" ? String(args.proposalId).trim() : "";
      if (proposalId) {
        // Proposal-bound confirmation: exact bytes the operator approved.
        const rawSelection = args.selectionIndex;
        const selection = typeof rawSelection === "number"
          ? { index: rawSelection }
          : { commandPath: typeof args.commandPath === "string" ? String(args.commandPath).trim() : "" };
        const result = await discovery.confirmDiscoveryProposal(proposalId, selection);
        if (!result.ok) {
          return JSON.stringify({ status: "error", message: `Could not confirm proposal "${proposalId}": ${result.reason}.` }, null, 2);
        }
        return JSON.stringify({
          status: "success",
          message: `Proposal "${proposalId}" confirmed and registered permanently.`,
          proposalId: result.proposalId,
          evidenceChanged: result.evidenceChanged,
          registration: result.registration,
          runtimeStatus: result.status,
        }, null, 2);
      }
      const rawName = String(args.toolId || "").trim();
      if (!rawName) return JSON.stringify({ status: "error", message: "toolId is required for confirm." });
      const commandPath = typeof args.commandPath === "string" ? String(args.commandPath).trim() : "";
      const result = await discovery.confirmDynamicCliTool(rawName, commandPath || null);
      if (!result.ok) {
        return JSON.stringify({ status: "error", message: `Could not register "${rawName}": ${result.reason}.` }, null, 2);
      }
      return JSON.stringify({
        status: "success",
        message: `Tool "${rawName}" registered permanently in the external CLI registry.`,
        registration: result.registration,
        runtimeStatus: result.status,
      }, null, 2);
    }

    if (action === "verify") {
      // Re-verifies a confirmed tool: pin integrity plus a fresh probe.
      // "changed" means the binary drifted since confirmation and must be re-confirmed.
      const rawName = String(args.toolId || "").trim();
      if (!rawName) return JSON.stringify({ status: "error", message: "toolId is required for verify." });
      // Static require: dynamic import() fails under Jest without --experimental-vm-modules.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { verifyConfirmedCliTool } = require("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js");
      const result = await verifyConfirmedCliTool(rawName);
      return JSON.stringify({
        status: result.ok ? "success" : "attention",
        toolId: result.toolId,
        pin: result.integrity.status,
        probe: result.probe,
        evidence: result.evidence,
        notice: result.integrity.status === "changed"
          ? "Binary drifted since confirmation. Re-run confirm to re-pin."
          : undefined,
      }, null, 2);
    }

    if (action === "exec-remote") {
      // Runs a confirmed tool ON the paired node that owns it. The node
      // re-resolves the binary from its own integrity pin and re-hashes
      // before spawning; nothing executes on this machine.
      const rawName = String(args.toolId || "").trim();
      const nodeId = String(args.nodeId || "").trim();
      if (!rawName) return JSON.stringify({ status: "error", message: "toolId is required for exec-remote." });
      if (!nodeId) {
        return JSON.stringify({
          status: "error",
          message: "nodeId is required for exec-remote (see federated discover results). Remote execution never runs locally.",
        });
      }
      const rawArgs = Array.isArray(args.args) ? args.args : [];
      const execArgs = rawArgs.filter((entry): entry is string => typeof entry === "string");
      const transport = buildDefaultMeshTransport();
      if (!transport) {
        return JSON.stringify({ status: "error", message: "Mesh transport unavailable on this host." });
      }
      if (!transport.requestRemoteExec) {
        return JSON.stringify({
          status: "error",
          nodeId,
          toolId: rawName,
          reason: "Remote execution is not published by the configured federated transport.",
          args: execArgs,
        }, null, 2);
      }
      const result = await transport.requestRemoteExec(nodeId, {
        toolId: rawName,
        expectedSha256: typeof args.expectedSha256 === "string" ? String(args.expectedSha256) : null,
        args: execArgs,
        timeoutMs: typeof args.timeoutMs === "number" ? args.timeoutMs : 30000,
        requestedBy: typeof args.requestedBy === "string" ? String(args.requestedBy) : "zavorth-cli-tools",
      });
      return JSON.stringify({
        status: result.ok ? "success" : "error",
        nodeId,
        toolId: rawName,
        reason: result.reason,
        result: result.result,
        elapsedMs: result.elapsedMs,
      }, null, 2);
    }

    if (action === "audit") {
      // One-shot integrity sweep over every recorded pin. Daemon hosts run
      // startIntegrityWatch for the continuous variant; the tool stays
      // request/response by design.
      // Static require: dynamic import() fails under Jest without --experimental-vm-modules.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { auditIntegrity } = require("../../../ai-gateway/shared/services/cli-runtime/cliIntegrityWatch.js") as typeof import("../../../ai-gateway/shared/services/cli-runtime/cliIntegrityWatch.js");
      const summary = auditIntegrity();
      return JSON.stringify({
        status: summary.changed > 0 || summary.unreadable > 0 ? "attention" : "success",
        ...summary,
      }, null, 2);
    }

    return JSON.stringify({ status: "error", message: `Unknown action: ${action}` });
  }
}
