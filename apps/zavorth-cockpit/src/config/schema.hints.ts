import {
  isSensitiveUrlConfigPath,
  SENSITIVE_URL_HINT_TAG,
} from "@zavorth/net-policy/redact-sensitive-url";
import type { z } from "zod";
import type { ConfigUiHints } from "../shared/config-ui-hints-types.js";
import { isPluginOwnedChannelConfigPath } from "./channel-config-keys.js";
import { FIELD_HELP } from "./schema.help.js";
import { INHERITED_DEFAULT_PLACEHOLDERS } from "./schema.inherited-defaults.js";
import { FIELD_LABELS } from "./schema.labels.js";
import { applyConfigTierHints } from "./schema.tiers.js";
import { walkConfigSchema } from "./schema.walk.js";
import { isSensitiveConfigPath } from "./sensitive-paths.js";
import { sensitive } from "./zod-schema.sensitive.js";

export type { ConfigUiHint, ConfigUiHints } from "../shared/config-ui-hints-types.js";

const GROUP_HINTS = [
  ["wizard", "Wizard", 20],
  ["update", "Update", 25],
  ["cli", "CLI", 26],
  ["diagnostics", "Diagnostics", 27],
  ["telemetry", "Telemetry", 28],
  ["logging", "Logging", 900],
  ["gateway", "Gateway", 30],
  ["nodeHost", "Node Host", 35],
  ["cloudWorkers", "Cloud Workers", 37],
  ["desktop", "Desktop", 38],
  ["database", "Database (Experimental)", 39],
  ["storage", "Storage", 39],
  ["agents", "Agents", 40],
  ["tools", "Tools", 50],
  ["bindings", "Bindings", 55],
  ["audio", "Audio", 60],
  ["models", "Models", 70],
  ["messages", "Messages", 80],
  ["commands", "Commands", 85],
  ["session", "Session", 90],
  ["cron", "Automations", 100],
  ["worktreeRoot", "Worktree Root", 105],
  ["worktreeAcceleration", "Worktree Acceleration", 106],
  ["worktreeMaxCount", "Maximum Managed Worktrees", 107],
  ["repositoryBranchPrefix", "Repository Branch Prefix", 108],
  ["hooks", "Hooks", 110],
  ["ui", "UI", 120],
  ["browser", "Browser", 130],
  ["talk", "Talk", 140],
  ["channels", "Messaging Channels", 150],
  ["skills", "Skills", 200],
  ["plugins", "Plugins", 205],
  ["discovery", "Discovery", 210],
  ["presence", "Presence", 220],
  ["voicewake", "Voice Wake", 230],
] as const;

// docsUrl targets task-oriented or beginner pages; configuration-reference anchors are banned.
const SECTION_DOCS_URLS = {
  accessGroups: "https://docs.zavorth.ai/channels/access-groups",
  messages: "https://docs.zavorth.ai/concepts/messages",
  tts: "https://docs.zavorth.ai/tools/tts",
  commands: "https://docs.zavorth.ai/tools/slash-commands",
  hooks: "https://docs.zavorth.ai/automation/hooks",
  cron: "https://docs.zavorth.ai/automation/cron-jobs",
  bindings: "https://docs.zavorth.ai/concepts/agent-bindings",
  plugins: "https://docs.zavorth.ai/plugins/manage-plugins",
  mcp: "https://docs.zavorth.ai/tools/mcp",
  memory: "https://docs.zavorth.ai/concepts/memory",
  talk: "https://docs.zavorth.ai/nodes/talk",
  gateway: "https://docs.zavorth.ai/gateway/configuration",
  browser: "https://docs.zavorth.ai/tools/browser",
  nodeHost: "https://docs.zavorth.ai/nodes",
  discovery: "https://docs.zavorth.ai/gateway/discovery",
  acp: "https://docs.zavorth.ai/tools/acp-agents",
  agents: "https://docs.zavorth.ai/concepts/agent",
  models: "https://docs.zavorth.ai/concepts/models",
  skills: "https://docs.zavorth.ai/tools/skills",
  tools: "https://docs.zavorth.ai/tools",
  session: "https://docs.zavorth.ai/concepts/session",
  security: "https://docs.zavorth.ai/gateway/security",
  approvals: "https://docs.zavorth.ai/tools/exec-approvals",
  env: "https://docs.zavorth.ai/help/environment",
  auth: "https://docs.zavorth.ai/concepts/oauth",
  update: "https://docs.zavorth.ai/install/updating",
  telemetry: "https://docs.zavorth.ai/gateway/telemetry",
  logging: "https://docs.zavorth.ai/logging",
  diagnostics: "https://docs.zavorth.ai/gateway/diagnostics",
  cli: "https://docs.zavorth.ai/cli",
  secrets: "https://docs.zavorth.ai/gateway/secrets",
  ui: "https://docs.zavorth.ai/web/control-ui",
  wizard: "https://docs.zavorth.ai/start/wizard",
  channels: "https://docs.zavorth.ai/channels",
  broadcast: "https://docs.zavorth.ai/channels/broadcast-groups",
  audio: "https://docs.zavorth.ai/nodes/audio",
  voicewake: "https://docs.zavorth.ai/nodes/voicewake",
  presence: "https://docs.zavorth.ai/concepts/presence",
  cloudWorkers: "https://docs.zavorth.ai/gateway/cloud-workers",
  database: "https://docs.zavorth.ai/reference/database-engines",
  storage: "https://docs.zavorth.ai/concepts/storage-locations",
  desktop: "https://docs.zavorth.ai/gateway/configuration",
  repositoryBranchPrefix: "https://docs.zavorth.ai/gateway/config-runtime#repositorybranchprefix",
  worktreeRoot: "https://docs.zavorth.ai/concepts/managed-worktrees",
  worktreeAcceleration: "https://docs.zavorth.ai/concepts/managed-worktrees",
  worktreeMaxCount: "https://docs.zavorth.ai/concepts/managed-worktrees",
  proxy: "https://docs.zavorth.ai/security/network-proxy",
  transcripts: "https://docs.zavorth.ai/plugins/meeting-plugins",
  surfaces: "https://docs.zavorth.ai/concepts/messages",
} as const satisfies Record<string, string>;

const FIELD_PLACEHOLDERS: Record<string, string> = {
  "plugins.entries.*.hooks.timeoutMs": "Automatic (per hook)",
  "plugins.entries.*.hooks.timeouts.*": "Automatic (plugin or hook default)",
  "gateway.cliAgents.enabled": "Default (enabled)",
  "nodeHost.autoUpdate.enabled": "Default (enabled)",
  "tools.loopDetection.enabled": "Default (post-compaction protection only)",
  "gateway.publicOrigin": "https://gateway.example.com",
  "gateway.remote.url": "ws://host:18789",
  "gateway.remote.tlsFingerprint": "sha256:ab12cd34…",
  "gateway.remote.sshTarget": "user@host",
  "gateway.remote.sshHostKeyPolicy": "strict",
  "gateway.controlUi.basePath": "/zavorth",
  "gateway.controlUi.environment.label": "edge",
  "gateway.controlUi.root": "dist/control-ui",
  "gateway.controlUi.allowedOrigins": "https://control.example.com",
  "gateway.push.apns.relay.baseUrl": "https://ios-push-relay.zavorth.ai",
  "agents.entries.*.identity.avatar": "avatars/zavorth.png",
};

/** Build core config UI hints while leaving plugin-owned channel hints to plugin schemas. */
export function buildBaseHints(): ConfigUiHints {
  const hints: ConfigUiHints = {};
  for (const [group, label, order] of GROUP_HINTS) {
    hints[group] = {
      label,
      group: label,
      order,
    };
  }
  for (const [path, docsUrl] of Object.entries(SECTION_DOCS_URLS)) {
    hints[path] = { ...hints[path], docsUrl };
  }
  for (const [metadata, field] of [
    [FIELD_LABELS, "label"],
    [FIELD_HELP, "help"],
    [FIELD_PLACEHOLDERS, "placeholder"],
    [INHERITED_DEFAULT_PLACEHOLDERS, "placeholder"],
  ] as const) {
    for (const [path, value] of Object.entries(metadata)) {
      if (!isPluginOwnedChannelConfigPath(path)) {
        hints[path] = { ...hints[path], [field]: value };
      }
    }
  }
  for (const path of ["agents.defaults.models.*", "agents.entries.*.models.*"]) {
    const runtimePath = `${path}.agentRuntime`;
    const codeModePath = `${path}.codeMode`;
    hints[runtimePath] = { ...hints[runtimePath], order: -2 };
    hints[codeModePath] = { ...hints[codeModePath], order: -1, placeholder: "Default" };
  }
  return applyConfigTierHints(hints);
}

/** Mark sensitive config paths in a hint map without overwriting explicit sensitivity metadata. */
export function applySensitiveHints(
  hints: ConfigUiHints,
  allowedKeys?: ReadonlySet<string>,
): ConfigUiHints {
  const next = { ...hints };
  const keys = allowedKeys ? [...allowedKeys] : Object.keys(next);
  for (const key of keys) {
    const current = next[key];
    if (current?.sensitive !== undefined) {
      continue;
    }
    if (isSensitiveConfigPath(key)) {
      next[key] = { ...current, sensitive: true };
    }
  }
  return next;
}

/** Add the sensitive-url tag to hint paths that carry URLs with credential risk. */
export function applySensitiveUrlHints(
  hints: ConfigUiHints,
  allowedKeys?: ReadonlySet<string>,
): ConfigUiHints {
  const next = { ...hints };
  const keys = allowedKeys ? [...allowedKeys] : Object.keys(next);
  for (const key of keys) {
    if (!isSensitiveUrlConfigPath(key)) {
      continue;
    }
    const current = next[key];
    const tags = new Set(current?.tags ?? []);
    tags.add(SENSITIVE_URL_HINT_TAG);
    next[key] = {
      ...current,
      tags: [...tags],
    };
  }
  return next;
}

/**
 * Traverses the Zod schema tree and returns a copy of `hints` with every
 * sensitive path marked and credential-bearing URL paths tagged.
 */
export function mapSensitivePaths(
  schema: z.ZodType,
  path: string,
  hints: ConfigUiHints,
): ConfigUiHints {
  const next = { ...hints };
  const urlPaths = new Set<string>();
  walkConfigSchema(schema, path, (fieldSchema, fieldPath) => {
    if (sensitive.has(fieldSchema)) {
      next[fieldPath] = { ...next[fieldPath], sensitive: true };
    }
    if (fieldPath && isSensitiveUrlConfigPath(fieldPath)) {
      urlPaths.add(fieldPath);
    }
  });
  return applySensitiveUrlHints(next, urlPaths);
}
