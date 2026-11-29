/**
 * Hot-path experience route support module.
 *
 * Model-owned free text only; never keyword-routes product features from free text.
 * Experience surface command routing lives in the experience route handler layer.
 */

import "server-only";
import { isAuthRequired } from "../../../shared/utils/apiAuth";
import { isTrustedLoopbackRequest } from "../../../shared/utils/loopbackRequest";
import { ExperienceCoreService } from "../../../../domain/surface/experience/ExperienceCoreService.js";
import {
  resolveDeclaredActorId,
  resolveMutationAuthority,
  type RequestAuthorityDenial,
  type RequestPrincipal,
} from "../../../shared/utils/requestAuthority";
import { createErrorResponse } from "../../../lib/api/errorResponse";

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

/**
 * Decides whether a request that presented no credential may still act as the
 * local operator.
 *
 * The management proxy already grants this posture — `requireLogin === false`,
 * or a password that was never set — but only for a request it can see is local
 * loopback. Reusing that same decision here keeps the route layer and the proxy
 * from disagreeing about who may act, which is what previously left a
 * no-password operator with a page that rendered and buttons that all failed.
 *
 * Loopback is decided from the runtime's bind configuration plus the address the
 * server actually observed on the socket, never from a request header, so a
 * remote caller cannot talk its way into the local operator.
 */
async function isLocalOperatorAuthority(request: Request): Promise<boolean> {
  if (await isAuthRequired()) {
    return false;
  }
  return isTrustedLoopbackRequest(request);
}

export type ExperienceCommandInput = {
  text: string;
  /**
   * The principal this command runs as, resolved by the boundary from a
   * verified credential. A route may not pass a value it read from the body.
   */
  actorId: string;
  responseProfile?: string;
  metadata?: Record<string, unknown> | null;
  intent?: string;
  learning?: Record<string, unknown>;
};

export type ExperienceCommand = {
  text: string;
  actorId: string;
  responseProfile: string | undefined;
  metadata: Record<string, unknown>;
};

const ALLOWED_METADATA_KEYS = new Set([
  'client',
  'model',
  'effort',
  'profileConfig',
  'source',
  'responseProfile',
]);

export function buildExperienceCommand(input: ExperienceCommandInput): ExperienceCommand {
  const text = String(input.text || '').trim();
  const actorId = String(input.actorId || '').trim();
  const responseProfile = input.responseProfile ? String(input.responseProfile) : undefined;

  const rawMetadata = input.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  const filtered: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rawMetadata)) {
    if (ALLOWED_METADATA_KEYS.has(key)) {
      filtered[key] = value;
    }
  }

  filtered.source = 'api/experience';
  filtered.actorId = actorId;
  if (responseProfile !== undefined) {
    filtered.responseProfile = responseProfile;
  }

  return {
    text,
    actorId,
    responseProfile,
    metadata: filtered,
  };
}

/**
 * Runs the state-change boundary for an Experience route and reports either the
 * authenticated principal (with the body's actor claim already checked) or the
 * response that denies the request.
 *
 * Every Experience route that mutates state — ask, approvals, learning, runtime
 * action — goes through here so the actor is derived once, from a credential,
 * and a body claiming a different actor never reaches the command layer.
 */
export async function authorizeExperienceMutation(
  request: Request,
  body: Record<string, unknown> | null | undefined,
): Promise<
  | { ok: true; principal: RequestPrincipal; actorId: string }
  | { ok: false; response: Response }
> {
  const resolved = await resolveMutationAuthority(request, {
    localOperatorAuthority: () => isLocalOperatorAuthority(request),
  });
  // The comparison is explicit because this package compiles without
  // `strictNullChecks`, where narrowing a discriminated union by truthiness
  // (`!resolved.ok`) does not narrow. `resolved.ok === false` narrows under
  // every compiler configuration this repository uses.
  if (resolved.ok === false) {
    return { ok: false, response: authorityDenialResponse(resolved.denial) };
  }

  const actorId = resolveDeclaredActorId(body, resolved.principal);
  if (!actorId) {
    return {
      ok: false,
      response: authorityDenialResponse({
        status: 403,
        type: 'forbidden',
        message: 'The declared actor is not the authenticated principal.',
      }),
    };
  }

  return { ok: true, principal: resolved.principal, actorId };
}

export function authorityDenialResponse(denial: RequestAuthorityDenial): Response {
  return createErrorResponse({
    status: denial.status,
    message: denial.message,
    type: denial.type,
  });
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

