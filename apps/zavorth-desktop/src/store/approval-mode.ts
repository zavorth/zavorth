import { atom } from 'nanostores'

export type ApprovalMode = 'manual' | 'off' | 'smart'
export type ApprovalModeRequester = (method: string, params?: Record<string, unknown>) => Promise<unknown>

const VALID_APPROVAL_MODES = new Set<ApprovalMode>(['manual', 'smart', 'off'])
const profileRevisions = new Map<string, number>()
const authoritativeModes = new Map<string, ApprovalMode>()

export const $approvalModes = atom<Record<string, ApprovalMode>>({})

function getCanonicalProfileKey(profileIdentifier: string): string {
  return profileIdentifier.trim() || 'default'
}

function bumpProfileRevision(profileIdentifier: string): number {
  const current = (profileRevisions.get(profileIdentifier) ?? 0) + 1
  profileRevisions.set(profileIdentifier, current)
  return current
}

function parseApprovalMode(inputCandidate: unknown): ApprovalMode {
  const sanitized = String(inputCandidate ?? '').trim().toLowerCase() as ApprovalMode
  return VALID_APPROVAL_MODES.has(sanitized) ? sanitized : 'manual'
}

export function approvalModeForProfile(profileIdentifier: string): ApprovalMode {
  const key = getCanonicalProfileKey(profileIdentifier)
  return $approvalModes.get()[key] ?? 'smart'
}

function updateLocalApprovalState(profileIdentifier: string, mode: ApprovalMode): void {
  const key = getCanonicalProfileKey(profileIdentifier)
  const currentStates = $approvalModes.get()
  $approvalModes.set({ ...currentStates, [key]: mode })
}

export function reconcileApprovalModeForProfile(profileIdentifier: string, remoteValue: unknown): ApprovalMode {
  const key = getCanonicalProfileKey(profileIdentifier)
  const resolvedMode = parseApprovalMode(remoteValue)

  bumpProfileRevision(key)
  authoritativeModes.set(key, resolvedMode)
  updateLocalApprovalState(key, resolvedMode)

  return resolvedMode
}

export async function syncApprovalModeForProfile(
  gatewayRequester: ApprovalModeRequester,
  profileIdentifier: string
): Promise<ApprovalMode> {
  const key = getCanonicalProfileKey(profileIdentifier)
  const expectedRevision = bumpProfileRevision(key)

  const response = (await gatewayRequester('config.get', { key: 'approvals.mode' })) as { value?: string }
  const parsed = parseApprovalMode(response?.value)

  if (profileRevisions.get(key) === expectedRevision) {
    authoritativeModes.set(key, parsed)
    updateLocalApprovalState(key, parsed)
  }

  return parsed
}

export async function setApprovalModeForProfile(
  gatewayRequester: ApprovalModeRequester,
  profileIdentifier: string,
  targetMode: ApprovalMode
): Promise<ApprovalMode> {
  const key = getCanonicalProfileKey(profileIdentifier)
  const expectedRevision = bumpProfileRevision(key)

  updateLocalApprovalState(key, targetMode)

  try {
    const response = (await gatewayRequester('config.set', {
      key: 'approvals.mode',
      value: targetMode
    })) as { value?: string }

    const verifiedMode = parseApprovalMode(response?.value)

    if (profileRevisions.get(key) === expectedRevision) {
      authoritativeModes.set(key, verifiedMode)
      updateLocalApprovalState(key, verifiedMode)
    }

    return verifiedMode
  } catch (rejection) {
    if (profileRevisions.get(key) === expectedRevision) {
      const rollbackMode = authoritativeModes.get(key) ?? 'smart'
      updateLocalApprovalState(key, rollbackMode)
    }
    throw rejection
  }
}
