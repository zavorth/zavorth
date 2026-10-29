/**
 * Client for the Zavorth control engine experience API.
 *
 * The control UI is a surface; the agent runtime lives in the control engine
 * (`zavorthControlPort`). This module delegates experience commands to that
 * runtime so the gateway never embeds a second agent.
 */

import { getRuntimePorts } from '@/lib/runtime/ports';

export type ControlEngineExperienceInput = {
  text: string;
  responseProfile?: string;
  sessionId?: string | null;
  metadata?: Record<string, unknown>;
};

export type ControlEngineExperienceResult = {
  ok: boolean;
  status: number;
  chat: Record<string, unknown>;
};

export class ControlEngineUnavailableError extends Error {
  constructor(baseUrl: string, cause: unknown) {
    super(`Control engine at ${baseUrl} is unavailable: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = 'ControlEngineUnavailableError';
  }
}

function resolveEngineBaseUrl(): string {
  const { zavorthControlPort } = getRuntimePorts();
  return `http://127.0.0.1:${zavorthControlPort}`;
}

export async function askControlEngineExperience(
  input: ControlEngineExperienceInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ControlEngineExperienceResult> {
  const baseUrl = resolveEngineBaseUrl();

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/api/experience/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: input.text,
        responseProfile: input.responseProfile,
        sessionId: input.sessionId ?? undefined,
        metadata: input.metadata ?? {},
      }),
    });
  } catch (error: unknown) {
    throw new ControlEngineUnavailableError(baseUrl, error);
  }

  const payload: unknown = await response.json().catch(() => null);
  const chat = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};

  return { ok: response.ok, status: response.status, chat };
}