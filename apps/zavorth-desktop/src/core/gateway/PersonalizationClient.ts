/*
 * The desktop's read/write path for the assistant avatar.
 *
 * The server owns the persona identity: `GET /api/onboarding/personalization`
 * returns the stored avatar plus the assistant name, and `PATCH` changes only
 * the avatar. Everything here goes through the same authenticated HTTP helper
 * the rest of the renderer uses, so there is no second transport and no
 * silent fallback to local storage.
 */

import { fetchGatewayHttpJson } from './gatewayHttpClient';

const PERSONALIZATION_PATH = '/api/onboarding/personalization';
const FALLBACK_ASSISTANT_NAME = 'Zavorth';

export interface AssistantAvatarIdentity {
  readonly avatar: string | null;
  readonly name: string;
}

export type AssistantAvatarReadOutcome =
  | { readonly ok: true; readonly identity: AssistantAvatarIdentity }
  | { readonly ok: false; readonly error: string };

export type AssistantAvatarWriteOutcome =
  | {
      readonly ok: true;
      readonly previous: string | null;
      readonly current: string | null;
    }
  | { readonly ok: false; readonly error: string };

interface PersonalizationStatusPayload {
  readonly avatar?: unknown;
  readonly identityName?: unknown;
}

interface PersonalizationPatchPayload {
  readonly previous?: unknown;
  readonly current?: unknown;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function fetchAssistantAvatarIdentity(): Promise<AssistantAvatarReadOutcome> {
  const result = await fetchGatewayHttpJson<PersonalizationStatusPayload>(PERSONALIZATION_PATH, {
    method: 'GET',
  });

  if (!result.ok || !result.data) {
    return {
      ok: false,
      error: result.error || 'The assistant identity could not be loaded.',
    };
  }

  const avatar = readString(result.data.avatar);
  const name = readString(result.data.identityName);

  return {
    ok: true,
    identity: {
      avatar: avatar || null,
      name: name || FALLBACK_ASSISTANT_NAME,
    },
  };
}

export async function patchAssistantAvatar(
  avatar: string | null,
): Promise<AssistantAvatarWriteOutcome> {
  const result = await fetchGatewayHttpJson<PersonalizationPatchPayload>(PERSONALIZATION_PATH, {
    method: 'PATCH',
    body: JSON.stringify({ avatar }),
  });

  if (!result.ok || !result.data) {
    return {
      ok: false,
      error: result.error || 'The assistant avatar could not be saved.',
    };
  }

  const previous = readString(result.data.previous);
  const current = readString(result.data.current);

  return {
    ok: true,
    previous: previous || null,
    current: current || null,
  };
}
