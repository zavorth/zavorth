/**
 * Hot-path experience route support module.
 *
 * Model-owned free text only; never keyword-routes product features from free text.
 * Experience surface command routing lives in the experience route handler layer.
 */

import "server-only";
import { ExperienceCoreService } from "../../../../domain/surface/experience/ExperienceCoreService.js";

export type ExperienceRouteContext = {
  route: 'home' | 'chat-v1' | 'actions' | string;
  source: string;
};

export function resolveExperienceRouteContext(input: Partial<ExperienceRouteContext>): ExperienceRouteContext {
  return {
    route: typeof input.route === 'string' ? input.route : 'home',
    source: typeof input.source === 'string' ? input.source : 'unknown',
  };
}

export type ExperienceCommandInput = {
  text: string;
  requestedBy?: string;
  responseProfile?: string;
  metadata?: Record<string, unknown> | null;
  intent?: string;
  learning?: Record<string, unknown>;
};

export type ExperienceCommand = {
  text: string;
  requestedBy: string;
  responseProfile: string | undefined;
  metadata: Record<string, unknown>;
};

const ALLOWED_METADATA_KEYS = new Set([
  'client',
  'model',
  'effort',
  'profileConfig',
  'source',
  'requestedBy',
  'responseProfile',
]);

new Set(['source', 'requestedBy', 'responseProfile']);

export function buildExperienceCommand(input: ExperienceCommandInput): ExperienceCommand {
  const text = String(input.text || '').trim();
  const requestedBy = String(input.requestedBy || 'control-ui');
  const responseProfile = input.responseProfile ? String(input.responseProfile) : undefined;

  const rawMetadata = input.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  const filtered: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rawMetadata)) {
    if (ALLOWED_METADATA_KEYS.has(key)) {
      filtered[key] = value;
    }
  }

  filtered.source = 'api/experience';
  filtered.requestedBy = requestedBy;
  if (responseProfile !== undefined) {
    filtered.responseProfile = responseProfile;
  }

  return {
    text,
    requestedBy,
    responseProfile,
    metadata: filtered,
  };
}

let experienceCoreService: ExperienceCoreService | null = null;

export function getExperienceCoreService(): ExperienceCoreService {
  if (!experienceCoreService) experienceCoreService = new ExperienceCoreService();
  return experienceCoreService;
}

export async function ensureExperienceAgentReady(): Promise<void> {
  if (!getExperienceCoreService().agentGateway) {
    throw new Error("The experience agent gateway is not configured.");
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

export function readExperienceQuery(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

export async function resolveRouteParams(
  params: Promise<Record<string, string>> | Record<string, string>,
): Promise<Record<string, string>> {
  return params instanceof Promise ? params : params;
}

