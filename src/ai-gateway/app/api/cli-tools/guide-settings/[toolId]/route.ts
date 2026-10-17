import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { getRuntimePorts } from "@/lib/runtime/ports";
import { getOpenCodeConfigPath } from "@/shared/services/cliRuntime";
import { getCliToolDefinition } from "@/shared/services/cli-runtime/cliToolsRegistry";
import { mergeOpenCodeConfig } from "@zavorth/domain/providers/infrastructure/gateway/opencodeConfig.js";
import { guideSettingsSaveSchema } from "@/shared/validation/schema-api";
import { isValidationFailure, validateBody } from "@/shared/validation/helpers";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { logger } from '@/shared/utils/logger';

/**
 * POST /api/cli-tools/guide-settings/:toolId
 *
 * Save configuration for guide-based tools that have config files.
 * Currently supports: continue, opencode
 */
export async function POST(request, { params }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  let rawBody;
  try {
    rawBody = await request.json();
  } catch (error: unknown) {
    logger.warn('[route] encoding failed', error);
    return NextResponse.json(
      {
        error: {
          message: "Invalid request",
          details: [{ field: "body", message: "Invalid JSON body" }],
        },
      },
      { status: 400 }
    );
  }

  const { toolId } = await params;
  const validation = validateBody(guideSettingsSaveSchema, rawBody);
  if (isValidationFailure(validation)) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const { baseUrl, apiKey, model } = validation.data;

  try {
    const handler = getGuideSettingsHandler(toolId);
    if (!handler) {
      return NextResponse.json(
        { error: `Direct config save not supported for: ${toolId}` },
        { status: 400 }
      );
    }
    return await handler({ baseUrl, apiKey, model });
  } catch (error: unknown) {
    logger.warn('[route] encoding failed', error);
    return NextResponse.json({ error: (error as unknown as Record<string, unknown>).message }, { status: 500 });
  }
}

const GUIDE_MERGE_STRATEGIES: Record<string, (args: { baseUrl: string; apiKey: string; model: string }) => Promise<NextResponse>> = {
  continue: saveContinueConfig,
  opencode: saveOpenCodeConfig,
  generic: saveGenericConfig,
};

function getGuideSettingsHandler(toolId: string) {
  const tool = getCliToolDefinition(toolId);
  if (!tool) return null;
  const strategy = tool.guideMergeStrategy || (tool.paths.config ? "generic" : null);
  if (!strategy) return null;
  return GUIDE_MERGE_STRATEGIES[strategy] || null;
}

async function saveGenericConfig(_config: { baseUrl: string; apiKey: string; model: string }) {
  return NextResponse.json(
    { error: "Generic config save not yet implemented for this tool. Add a merge strategy to GUIDE_SETTINGS_HANDLERS." },
    { status: 400 }
  );
}

/**
 * Save Continue config to ~/.continue/config.json
 * Merges with existing config if present.
 */
interface ContinueModelEntry {
  apiBase?: unknown;
  apiKey?: unknown;
  ZavorthGatewayManaged?: unknown;
  [key: string]: unknown;
}

async function saveContinueConfig({ baseUrl, apiKey, model }) {
  const { apiPort } = getRuntimePorts();
  const configPath = path.join(os.homedir(), ".continue", "config.json");
  const configDir = path.dirname(configPath);

  // Ensure dir exists
  await fs.mkdir(configDir, { recursive: true });

  // Read existing config if any
  let existingConfig: Record<string, unknown> = {};
  try {
    const raw = await fs.readFile(configPath, "utf-8");
    existingConfig = JSON.parse(raw);
  } catch (error: unknown) {
      // No existing config or invalid JSON â€” start fresh
      logger.warn('[route] JSON parse failed', error);
    }

  // Build the ZavorthGateway model entry
  const normalizedBaseUrl = String(baseUrl || "")
    .trim()
    .replace(/\/+$/, "");
  const routerModel = {
    apiBase: normalizedBaseUrl,
    title: model,
    model: model,
    provider: "openai",
    apiKey: apiKey || "sk_ZavorthGateway",
    ZavorthGatewayManaged: true,
  };

  // Merge into existing models array
  const models = (existingConfig.models || []) as ContinueModelEntry[];

  function normalizeApiBase(value: unknown): string {
    return String(value || "")
      .trim()
      .replace(/\/+$/, "")
      .toLowerCase();
  }

  // Check if ZavorthGateway entry already exists and update it, or add new
  const existingIdx = models.findIndex(
    (m) =>
      m &&
      (m.ZavorthGatewayManaged === true ||
        normalizeApiBase(m.apiBase) === normalizedBaseUrl.toLowerCase() ||
        normalizeApiBase(m.apiBase).includes("ZavorthGateway") ||
        normalizeApiBase(m.apiBase).includes(`localhost:${apiPort}`) ||
        normalizeApiBase(m.apiBase).includes(`127.0.0.1:${apiPort}`) ||
        String(m.apiKey || "")
          .toLowerCase()
          .includes("sk_ZavorthGateway"))
  );

  if (existingIdx >= 0) {
    models[existingIdx] = routerModel;
  } else {
    models.push(routerModel);
  }

  existingConfig.models = models;

  // Write back
  await fs.writeFile(configPath, JSON.stringify(existingConfig, null, 2), "utf-8");

  return NextResponse.json({
    success: true,
    message: `Continue config saved to ${configPath}`,
    configPath,
  });
}

/**
 * Save OpenCode config to:
 * - Linux/macOS: ~/.config/opencode/opencode.json (XDG_CONFIG_HOME aware)
 * - Windows: %APPDATA%/opencode/opencode.json
 *
 * (#524) OpenCode was silently failing because this handler was missing.
 */
async function saveOpenCodeConfig({ baseUrl, apiKey, model }) {
  const configPath = getOpenCodeConfigPath();
  const configDir = path.dirname(configPath);

  // Ensure config directory exists
  await fs.mkdir(configDir, { recursive: true });

  const normalizedBaseUrl = String(baseUrl || "")
    .trim()
    .replace(/\/+$/, "");

  // Read existing JSON to preserve other provider entries
  let existingConfig: Record<string, unknown> = {};
  try {
    const raw = await fs.readFile(configPath, "utf-8");
    existingConfig = JSON.parse(raw);
  } catch (error: unknown) {
      // File doesn't exist or invalid JSON â€” start fresh
      logger.warn('[route] JSON parse failed', error);
    }

  const nextConfig = mergeOpenCodeConfig(existingConfig, {
    baseUrl: normalizedBaseUrl,
    apiKey,
    model,
  });

  await fs.writeFile(configPath, JSON.stringify(nextConfig, null, 2), "utf-8");

  return NextResponse.json({
    success: true,
    message: `OpenCode config saved to ${configPath}`,
    configPath,
  });
}
