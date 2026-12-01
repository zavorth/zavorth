import crypto from 'node:crypto';
import type { CockpitDatabase } from './CockpitDatabase.js';
import type { CockpitAdapterResult } from './CockpitSessionBranchAdapter.js';

const DEVICE_PAIRING_PENDING_TTL_MS = 5 * 60 * 1000;
const OPERATOR_ROLE = 'operator';
const OPERATOR_SCOPE_PREFIX = 'operator.';
const ADMIN_SCOPE = 'operator.admin';

const OPERATOR_SCOPE_IMPLIES: Readonly<Record<string, readonly string[]>> = {
  'operator.admin': [
    'operator.admin',
    'operator.read',
    'operator.write',
    'operator.approvals',
    'operator.pairing',
  ],
  'operator.write': ['operator.write', 'operator.read'],
};

export type CockpitCallerContext = {
  readonly deviceId?: string | null;
  readonly isDeviceTokenAuth?: boolean;
  readonly scopes?: readonly string[];
  readonly userId?: string | null;
};

export type DeviceTokenSummary = {
  readonly role: string;
  readonly scopes: readonly string[];
  readonly createdAtMs: number;
  readonly rotatedAtMs?: number;
  readonly revokedAtMs?: number;
  readonly lastUsedAtMs?: number;
};

export type RedactedPairedDevice = {
  readonly deviceId: string;
  readonly publicKey: string;
  readonly platform?: string;
  readonly operatorLabel?: string;
  readonly role: string;
  readonly roles: readonly string[];
  readonly scopes: readonly string[];
  readonly createdAtMs: number;
  readonly approvedAtMs: number;
  readonly lastSeenAtMs?: number;
  readonly connected?: boolean;
  readonly tokens: Record<string, DeviceTokenSummary>;
};

export type PendingDevicePairing = {
  readonly requestId: string;
  readonly deviceId: string;
  readonly publicKey: string;
  readonly platform?: string;
  readonly role: string;
  readonly roles: readonly string[];
  readonly scopes: readonly string[];
  readonly isRepair: boolean;
  readonly ts: number;
};

export type DeviceAuthzContext = {
  readonly callerDeviceId: string | null;
  readonly callerScopes: readonly string[];
  readonly isAdminCaller: boolean;
  readonly hasExplicitScopes: boolean;
};

export interface CockpitDeviceRegistryAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly getCallerContext?: () => CockpitCallerContext | null;
  readonly hasConnectedClientsForDevice?: (deviceId: string) => boolean;
  readonly invalidateClientsForDevice?: (
    deviceId: string,
    info: { readonly role?: string; readonly reason: string },
  ) => void;
  readonly disconnectClientsForDevice?: (
    deviceId: string,
    info?: { readonly role?: string },
  ) => void;
}

type StoredPairedRow = {
  readonly deviceId: string;
  readonly publicKey: string;
  readonly platform: string | null;
  readonly operatorLabel: string | null;
  readonly role: string;
  readonly roles: readonly string[];
  readonly scopes: readonly string[];
  readonly approvedScopes: readonly string[];
  readonly createdAtMs: number;
  readonly approvedAtMs: number;
  readonly lastSeenAtMs: number | null;
};

type StoredTokenRow = {
  readonly deviceId: string;
  readonly role: string;
  readonly tokenHash: string;
  readonly scopes: readonly string[];
  readonly createdAtMs: number;
  readonly rotatedAtMs: number | null;
  readonly revokedAtMs: number | null;
  readonly lastUsedAtMs: number | null;
};

function normalizeScopes(scopes: readonly string[] | undefined): string[] {
  if (!scopes) return [];
  const unique = new Set<string>();
  for (const scope of scopes) {
    const trimmed = scope.trim();
    if (trimmed) unique.add(trimmed);
  }
  return [...unique];
}

function normalizeRoles(roles: readonly string[] | undefined, fallbackRole?: string): string[] {
  const unique = new Set<string>();
  for (const role of roles ?? []) {
    const trimmed = role.trim();
    if (trimmed) unique.add(trimmed);
  }
  if (fallbackRole?.trim()) {
    unique.add(fallbackRole.trim());
  }
  return [...unique];
}

function expandAllowedOperatorScopes(allowedScopes: readonly string[]): Set<string> {
  const expanded = new Set<string>();
  for (const raw of allowedScopes) {
    const scope = raw.trim();
    if (!scope) continue;
    expanded.add(scope);
    const implied = OPERATOR_SCOPE_IMPLIES[scope];
    if (implied) {
      for (const item of implied) expanded.add(item);
    }
  }
  return expanded;
}

function roleScopesAllow(params: {
  readonly role: string;
  readonly requestedScopes: readonly string[];
  readonly allowedScopes: readonly string[];
}): boolean {
  const role = params.role.trim();
  const requested = normalizeScopes(params.requestedScopes);
  if (requested.length === 0) return true;
  if (role === OPERATOR_ROLE) {
    const expanded = expandAllowedOperatorScopes(params.allowedScopes);
    return requested.every((scope) => scope.startsWith(OPERATOR_SCOPE_PREFIX) && expanded.has(scope));
  }
  const allowedSet = new Set(normalizeScopes(params.allowedScopes));
  return requested.every((scope) => !scope.startsWith(OPERATOR_SCOPE_PREFIX) && allowedSet.has(scope));
}

function resolveMissingRequestedScope(params: {
  readonly role: string;
  readonly requestedScopes: readonly string[];
  readonly allowedScopes: readonly string[];
}): string | null {
  const role = params.role.trim();
  const requested = normalizeScopes(params.requestedScopes);
  if (role === OPERATOR_ROLE) {
    const expanded = expandAllowedOperatorScopes(params.allowedScopes);
    for (const scope of requested) {
      if (!expanded.has(scope)) return scope;
    }
    return null;
  }
  const allowedSet = new Set(normalizeScopes(params.allowedScopes));
  for (const scope of requested) {
    if (!allowedSet.has(scope)) return scope;
  }
  return null;
}

function resolveScopeOutsideRequestedRoles(params: {
  readonly requestedRoles: readonly string[];
  readonly requestedScopes: readonly string[];
}): string | null {
  const hasOperatorRole = params.requestedRoles.includes(OPERATOR_ROLE);
  const hasNonOperatorRole = params.requestedRoles.some((r) => r !== OPERATOR_ROLE);
  for (const scope of normalizeScopes(params.requestedScopes)) {
    const isOperatorScope = scope.startsWith(OPERATOR_SCOPE_PREFIX);
    if (isOperatorScope && !hasOperatorRole) return scope;
    if (!isOperatorScope && !hasNonOperatorRole) return scope;
  }
  return null;
}

function resolveRoleTokenScopes(role: string, scopes: readonly string[] | undefined): string[] {
  const normalized = normalizeScopes(scopes);
  if (role.trim() === OPERATOR_ROLE) {
    return normalized.filter((scope) => scope.startsWith(OPERATOR_SCOPE_PREFIX));
  }
  return normalized.filter((scope) => !scope.startsWith(OPERATOR_SCOPE_PREFIX));
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function safeEqualHexHash(providedRawToken: string, storedHexHash: string): boolean {
  if (!providedRawToken.trim() || !storedHexHash) return false;
  const candidate = Buffer.from(hashToken(providedRawToken), 'hex');
  const expected = Buffer.from(storedHexHash, 'hex');
  if (candidate.length === 0 || candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

/**
 * Canonical Cockpit device pairing registry, token lifecycle, authorization, and audit adapter.
 */
export class CockpitDeviceRegistryAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #getCallerContext?: () => CockpitCallerContext | null;
  readonly #hasConnectedClientsForDevice?: (deviceId: string) => boolean;
  readonly #invalidateClientsForDevice?: CockpitDeviceRegistryAdapterDeps['invalidateClientsForDevice'];
  readonly #disconnectClientsForDevice?: CockpitDeviceRegistryAdapterDeps['disconnectClientsForDevice'];

  constructor(deps: CockpitDeviceRegistryAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#sendEvent = deps.sendEvent;
    this.#getCallerContext = deps.getCallerContext;
    this.#hasConnectedClientsForDevice = deps.hasConnectedClientsForDevice;
    this.#invalidateClientsForDevice = deps.invalidateClientsForDevice;
    this.#disconnectClientsForDevice = deps.disconnectClientsForDevice;
  }

  resolveCallerAuthz(caller?: CockpitCallerContext | null): DeviceAuthzContext {
    const resolved = caller ?? this.#getCallerContext?.() ?? null;
    if (!resolved) {
      // Unscoped host-local calls (without device-token identity) carry local gateway operator authority,
      // while cross-device raw token delivery still requires a matching deviceId.
      return {
        callerDeviceId: null,
        callerScopes: [ADMIN_SCOPE, 'operator.read', 'operator.write', 'operator.approvals', 'operator.pairing'],
        isAdminCaller: true,
        hasExplicitScopes: false,
      };
    }
    const callerScopes = normalizeScopes(resolved.scopes);
    const callerDeviceId = resolved.isDeviceTokenAuth
      ? (resolved.deviceId?.trim() || null)
      : (resolved.deviceId?.trim() || null);
    return {
      callerDeviceId,
      callerScopes,
      isAdminCaller: callerScopes.includes(ADMIN_SCOPE),
      hasExplicitScopes: true,
    };
  }

  listDevices(caller?: CockpitCallerContext | null): CockpitAdapterResult<{
    pending: PendingDevicePairing[];
    paired: RedactedPairedDevice[];
  }> {
    this.#pruneExpiredPending(this.#now());
    const authz = this.resolveCallerAuthz(caller);
    const pendingAll = this.#readAllPending();
    const pairedAll = this.#readAllPaired();

    const visiblePending = authz.callerDeviceId && !authz.isAdminCaller
      ? pendingAll.filter((req) => req.deviceId === authz.callerDeviceId)
      : pendingAll;
    const visiblePaired = authz.callerDeviceId && !authz.isAdminCaller
      ? pairedAll.filter((dev) => dev.deviceId === authz.callerDeviceId)
      : pairedAll;

    return {
      ok: true,
      result: {
        pending: visiblePending,
        paired: visiblePaired.map((dev) =>
          this.#redactPairedDevice(
            dev,
            this.#readTokensForDevice(dev.deviceId),
            this.#hasConnectedClientsForDevice?.(dev.deviceId),
          ),
        ),
      },
    };
  }

  requestPairing(input: {
    readonly deviceId: string;
    readonly publicKey: string;
    readonly platform?: string;
    readonly role?: string;
    readonly roles?: readonly string[];
    readonly scopes?: readonly string[];
  }): CockpitAdapterResult<PendingDevicePairing> {
    const deviceId = input.deviceId.trim();
    const publicKey = input.publicKey.trim();
    if (!deviceId || !publicKey) {
      return { ok: false, code: 'invalid_params', message: 'deviceId and publicKey are required.' };
    }
    const nowMs = this.#now();
    const role = input.role?.trim() || OPERATOR_ROLE;
    const roles = normalizeRoles(input.roles, role);
    const scopes = normalizeScopes(input.scopes ?? ['operator.read']);

    const entry = this.#db.runInTransaction(() => {
      this.#pruneExpiredPending(nowMs);
      const existingPaired = this.#readPairedDevice(deviceId);
      const isRepair = Boolean(existingPaired);

      this.#db.db.prepare('DELETE FROM cockpit_device_pending WHERE device_id = ?;').run(deviceId);
      const requestId = `pair-${crypto.randomUUID().slice(0, 8)}`;
      const pending: PendingDevicePairing = {
        requestId,
        deviceId,
        publicKey,
        ...(input.platform?.trim() ? { platform: input.platform.trim() } : {}),
        role,
        roles,
        scopes,
        isRepair,
        ts: nowMs,
      };
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_device_pending (
            request_id, device_id, public_key, platform, role, roles_json, scopes_json,
            is_repair, ts, refreshed_at_ms, expires_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?);`,
        )
        .run(
          pending.requestId,
          pending.deviceId,
          pending.publicKey,
          pending.platform ?? null,
          pending.role,
          JSON.stringify(pending.roles),
          JSON.stringify(pending.scopes),
          pending.isRepair ? 1 : 0,
          pending.ts,
          nowMs + DEVICE_PAIRING_PENDING_TTL_MS,
        );
      return pending;
    });

    this.#sendEvent?.('device.pair.requested', entry);
    return { ok: true, result: entry };
  }

  approvePairing(
    requestId: string,
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{ requestId: string; device: RedactedPairedDevice }> {
    const cleanId = requestId.trim();
    if (!cleanId) {
      return { ok: false, code: 'invalid_params', message: 'requestId is required.' };
    }
    const authz = this.resolveCallerAuthz(caller);
    const nowMs = this.#now();

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{
      requestId: string;
      device: RedactedPairedDevice;
      nodeGenerationChanged: boolean;
    }> => {
      this.#pruneExpiredPending(nowMs);
      const pending = this.#readPendingById(cleanId);
      if (!pending) {
        return { ok: false, code: 'request_not_found', message: `Unknown pairing requestId: ${cleanId}` };
      }

      if (!authz.isAdminCaller) {
        if (authz.callerDeviceId && pending.deviceId !== authz.callerDeviceId) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.approve',
            reason: 'device-ownership-mismatch',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: pending.deviceId,
          });
          return { ok: false, code: 'device_ownership_mismatch', message: 'Device pairing approval denied.' };
        }
        if (pending.roles.some((role) => role !== OPERATOR_ROLE)) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.approve',
            reason: 'role-management-requires-admin',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: pending.deviceId,
          });
          return { ok: false, code: 'role_management_requires_admin', message: 'Device pairing approval denied.' };
        }
      }

      const roleMismatchScope = resolveScopeOutsideRequestedRoles({
        requestedRoles: pending.roles,
        requestedScopes: pending.scopes,
      });
      if (roleMismatchScope) {
        this.#recordAudit({
          action: 'device.pairing.denied',
          outcome: 'denied',
          severity: 'medium',
          policyId: 'gateway.device-pairing',
          controlId: 'device.pair.approve',
          reason: 'scope-outside-requested-roles',
          callerDeviceId: authz.callerDeviceId,
          targetDeviceId: pending.deviceId,
          attributes: { scope: roleMismatchScope },
        });
        return {
          ok: false,
          code: 'scope_outside_requested_roles',
          message: `Invalid scope for requested roles: ${roleMismatchScope}`,
        };
      }

      const existing = this.#readPairedDevice(pending.deviceId);
      const existingTokens = existing ? this.#readTokensForDevice(pending.deviceId) : new Map<string, StoredTokenRow>();
      const mergedRoles = normalizeRoles([...(existing?.roles ?? []), ...pending.roles], pending.role);
      const approvedScopes = normalizeScopes([...(existing?.approvedScopes ?? existing?.scopes ?? []), ...pending.scopes]);

      for (const roleForToken of pending.roles) {
        const nextScopes = resolveRoleTokenScopes(roleForToken, pending.scopes);
        if (roleForToken === OPERATOR_ROLE && nextScopes.length > 0) {
          const missing = resolveMissingRequestedScope({
            role: OPERATOR_ROLE,
            requestedScopes: nextScopes,
            allowedScopes: authz.callerScopes,
          });
          if (missing) {
            this.#recordAudit({
              action: 'device.pairing.denied',
              outcome: 'denied',
              severity: 'medium',
              policyId: 'gateway.device-pairing',
              controlId: 'device.pair.approve',
              reason: 'caller-missing-scope',
              callerDeviceId: authz.callerDeviceId,
              targetDeviceId: pending.deviceId,
              attributes: { scope: missing },
            });
            return {
              ok: false,
              code: 'caller_missing_scope',
              message: `Missing required caller scope: ${missing}`,
            };
          }
        }
      }

      const createdAtMs = existing?.createdAtMs ?? nowMs;
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_device_paired (
            device_id, public_key, platform, operator_label, role, roles_json,
            scopes_json, approved_scopes_json, created_at_ms, approved_at_ms, last_seen_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (device_id) DO UPDATE SET
            public_key = excluded.public_key,
            platform = COALESCE(excluded.platform, cockpit_device_paired.platform),
            role = excluded.role,
            roles_json = excluded.roles_json,
            scopes_json = excluded.scopes_json,
            approved_scopes_json = excluded.approved_scopes_json,
            approved_at_ms = excluded.approved_at_ms;`,
        )
        .run(
          pending.deviceId,
          pending.publicKey,
          pending.platform ?? existing?.platform ?? null,
          existing?.operatorLabel ?? null,
          pending.role,
          JSON.stringify(mergedRoles),
          JSON.stringify(approvedScopes),
          JSON.stringify(approvedScopes),
          createdAtMs,
          nowMs,
          existing?.lastSeenAtMs ?? null,
        );

      for (const roleForToken of pending.roles) {
        const roleScopes = resolveRoleTokenScopes(roleForToken, pending.scopes);
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const prev = existingTokens.get(roleForToken);
        this.#db.db
          .prepare(
            `INSERT INTO cockpit_device_tokens (
              device_id, role, token_hash, scopes_json, created_at_ms, rotated_at_ms, revoked_at_ms, last_used_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
            ON CONFLICT (device_id, role) DO UPDATE SET
              token_hash = excluded.token_hash,
              scopes_json = excluded.scopes_json,
              rotated_at_ms = excluded.rotated_at_ms,
              revoked_at_ms = NULL;`,
          )
          .run(
            pending.deviceId,
            roleForToken,
            hashToken(rawToken),
            JSON.stringify(roleScopes),
            prev?.createdAtMs ?? nowMs,
            prev ? nowMs : null,
            prev?.lastUsedAtMs ?? null,
          );
      }

      this.#db.db.prepare('DELETE FROM cockpit_device_pending WHERE request_id = ?;').run(pending.requestId);

      this.#recordAudit({
        action: 'device.pairing.approved',
        outcome: 'success',
        severity: 'low',
        policyId: 'gateway.device-pairing',
        controlId: 'device.pair.approve',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: pending.deviceId,
        attributes: {
          role_count: mergedRoles.length,
          scope_count: approvedScopes.length,
        },
      });

      const saved = this.#readPairedDevice(pending.deviceId)!;
      const savedTokens = this.#readTokensForDevice(pending.deviceId);
      const nodeGenerationChanged = Boolean(existing && mergedRoles.includes('node') && existing.publicKey !== pending.publicKey);
      return {
        ok: true,
        result: {
          requestId: pending.requestId,
          device: this.#redactPairedDevice(saved, savedTokens),
          nodeGenerationChanged,
        },
      };
    });

    if (!outcome.ok) {
      return outcome;
    }

    if (outcome.result.nodeGenerationChanged) {
      this.#invalidateClientsForDevice?.(outcome.result.device.deviceId, {
        role: 'node',
        reason: 'device-pairing-reapproved',
      });
      queueMicrotask(() => {
        this.#disconnectClientsForDevice?.(outcome.result.device.deviceId, { role: 'node' });
      });
    }

    this.#sendEvent?.('device.pair.resolved', {
      requestId: outcome.result.requestId,
      deviceId: outcome.result.device.deviceId,
      decision: 'approved',
      ts: nowMs,
    });

    return {
      ok: true,
      result: {
        requestId: outcome.result.requestId,
        device: outcome.result.device,
      },
    };
  }

  rejectPairing(
    requestId: string,
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{ requestId: string; deviceId: string; rejected: true }> {
    const cleanId = requestId.trim();
    if (!cleanId) {
      return { ok: false, code: 'invalid_params', message: 'requestId is required.' };
    }
    const authz = this.resolveCallerAuthz(caller);
    const nowMs = this.#now();

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{ requestId: string; deviceId: string; rejected: true }> => {
      this.#pruneExpiredPending(nowMs);
      const pending = this.#readPendingById(cleanId);
      if (!pending) {
        return { ok: false, code: 'request_not_found', message: `Unknown pairing requestId: ${cleanId}` };
      }
      if (authz.callerDeviceId && !authz.isAdminCaller && pending.deviceId !== authz.callerDeviceId) {
        this.#recordAudit({
          action: 'device.pairing.denied',
          outcome: 'denied',
          severity: 'medium',
          policyId: 'gateway.device-pairing',
          controlId: 'device.pair.reject',
          reason: 'device-ownership-mismatch',
          callerDeviceId: authz.callerDeviceId,
          targetDeviceId: pending.deviceId,
        });
        return { ok: false, code: 'device_ownership_mismatch', message: 'Device pairing rejection denied.' };
      }

      this.#db.db.prepare('DELETE FROM cockpit_device_pending WHERE request_id = ?;').run(cleanId);
      this.#recordAudit({
        action: 'device.pairing.rejected',
        outcome: 'success',
        severity: 'low',
        policyId: 'gateway.device-pairing',
        controlId: 'device.pair.reject',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: pending.deviceId,
      });
      return { ok: true, result: { requestId: cleanId, deviceId: pending.deviceId, rejected: true } };
    });

    if (outcome.ok) {
      this.#sendEvent?.('device.pair.resolved', {
        requestId: outcome.result.requestId,
        deviceId: outcome.result.deviceId,
        decision: 'rejected',
        ts: nowMs,
      });
    }
    return outcome;
  }

  removeDevice(
    deviceId: string,
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{ deviceId: string; removed: true }> {
    const cleanId = deviceId.trim();
    if (!cleanId) {
      return { ok: false, code: 'invalid_params', message: 'deviceId is required.' };
    }
    const authz = this.resolveCallerAuthz(caller);

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{ deviceId: string; removed: true }> => {
      const existing = this.#readPairedDevice(cleanId);
      if (!existing) {
        return { ok: false, code: 'device_not_found', message: `Unknown deviceId: ${cleanId}` };
      }
      if (authz.callerDeviceId && !authz.isAdminCaller) {
        if (authz.callerDeviceId !== cleanId) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.remove',
            reason: 'device-ownership-mismatch',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: cleanId,
          });
          return { ok: false, code: 'device_ownership_mismatch', message: 'Device pairing removal denied.' };
        }
        if (this.#deviceHasNonOperatorRole(existing)) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.remove',
            reason: 'role-management-requires-admin',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: cleanId,
          });
          return { ok: false, code: 'role_management_requires_admin', message: 'Device pairing removal denied.' };
        }
      }

      this.#db.db.prepare('DELETE FROM cockpit_device_paired WHERE device_id = ?;').run(cleanId);
      this.#db.db.prepare('DELETE FROM cockpit_device_pending WHERE device_id = ?;').run(cleanId);
      this.#recordAudit({
        action: 'device.pairing.removed',
        outcome: 'success',
        severity: 'medium',
        policyId: 'gateway.device-pairing',
        controlId: 'device.pair.remove',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
      });
      return { ok: true, result: { deviceId: cleanId, removed: true } };
    });

    if (outcome.ok) {
      this.#invalidateClientsForDevice?.(cleanId, { reason: 'device-pair-removed' });
      queueMicrotask(() => {
        this.#disconnectClientsForDevice?.(cleanId);
      });
      this.#sendEvent?.('device.pair.changed', { removedDeviceId: cleanId });
    }
    return outcome;
  }

  renameDevice(
    deviceId: string,
    label: string,
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{ deviceId: string; label: string }> {
    const cleanId = deviceId.trim();
    const cleanLabel = label.trim();
    if (!cleanId || !cleanLabel) {
      return { ok: false, code: 'invalid_params', message: 'deviceId and non-empty label are required.' };
    }
    const authz = this.resolveCallerAuthz(caller);

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{ deviceId: string; label: string }> => {
      const existing = this.#readPairedDevice(cleanId);
      if (!existing) {
        return { ok: false, code: 'device_not_found', message: `Unknown deviceId: ${cleanId}` };
      }
      if (authz.callerDeviceId && !authz.isAdminCaller) {
        if (authz.callerDeviceId !== cleanId) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.rename',
            reason: 'device-ownership-mismatch',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: cleanId,
          });
          return { ok: false, code: 'device_ownership_mismatch', message: 'Device pairing rename denied.' };
        }
        if (this.#deviceHasNonOperatorRole(existing)) {
          this.#recordAudit({
            action: 'device.pairing.denied',
            outcome: 'denied',
            severity: 'medium',
            policyId: 'gateway.device-pairing',
            controlId: 'device.pair.rename',
            reason: 'role-management-requires-admin',
            callerDeviceId: authz.callerDeviceId,
            targetDeviceId: cleanId,
          });
          return { ok: false, code: 'role_management_requires_admin', message: 'Device pairing rename denied.' };
        }
      }

      this.#db.db
        .prepare('UPDATE cockpit_device_paired SET operator_label = ? WHERE device_id = ?;')
        .run(cleanLabel, cleanId);
      this.#recordAudit({
        action: 'device.pairing.renamed',
        outcome: 'success',
        severity: 'low',
        policyId: 'gateway.device-pairing',
        controlId: 'device.pair.rename',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
      });
      return { ok: true, result: { deviceId: cleanId, label: cleanLabel } };
    });

    if (outcome.ok) {
      this.#sendEvent?.('device.pair.changed', { deviceId: cleanId, label: cleanLabel });
    }
    return outcome;
  }

  rotateToken(
    input: { readonly deviceId: string; readonly role?: string; readonly scopes?: readonly string[] },
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{
    deviceId: string;
    role: string;
    token?: string;
    scopes: readonly string[];
    rotatedAtMs: number;
    tokenDelivery: 'in-band' | 'withheld-cross-device';
  }> {
    const cleanId = input.deviceId.trim();
    const cleanRole = (input.role ?? OPERATOR_ROLE).trim();
    if (!cleanId || !cleanRole) {
      return { ok: false, code: 'invalid_params', message: 'deviceId and role are required.' };
    }
    const authz = this.resolveCallerAuthz(caller);
    const nowMs = this.#now();

    const deny = (code: string, reason: string, scope?: string): CockpitAdapterResult<never> => {
      this.#recordAudit({
        action: 'device.token.rotation_denied',
        outcome: 'denied',
        severity: 'medium',
        policyId: 'gateway.device-token',
        controlId: 'device.token.rotate',
        reason,
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
        attributes: { role: cleanRole, ...(scope ? { scope } : {}) },
      });
      return { ok: false, code, message: 'Device token rotation denied.' };
    };

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{
      deviceId: string;
      role: string;
      token?: string;
      scopes: readonly string[];
      rotatedAtMs: number;
      tokenDelivery: 'in-band' | 'withheld-cross-device';
    }> => {
      if (authz.callerDeviceId && authz.callerDeviceId !== cleanId && !authz.isAdminCaller) {
        return deny('device_ownership_mismatch', 'device-ownership-mismatch');
      }
      if (!authz.isAdminCaller && cleanRole !== OPERATOR_ROLE) {
        return deny('role_management_requires_admin', 'role-management-requires-admin');
      }

      const device = this.#readPairedDevice(cleanId);
      if (!device) {
        return { ok: false, code: 'device_not_found', message: `Unknown deviceId: ${cleanId}` };
      }
      if (!device.roles.includes(cleanRole)) {
        return deny('unknown_device_or_role', 'unknown-device-or-role');
      }

      const tokens = this.#readTokensForDevice(cleanId);
      const existingToken = tokens.get(cleanRole);
      const requestedScopes = normalizeScopes(input.scopes ?? existingToken?.scopes ?? device.scopes);

      if (!roleScopesAllow({ role: cleanRole, requestedScopes, allowedScopes: device.approvedScopes })) {
        return deny('scope_outside_approved_baseline', 'scope-outside-approved-baseline');
      }
      if (cleanRole === OPERATOR_ROLE) {
        const missing = resolveMissingRequestedScope({
          role: OPERATOR_ROLE,
          requestedScopes,
          allowedScopes: authz.callerScopes,
        });
        if (missing) {
          return deny('caller_missing_scope', 'caller-missing-scope', missing);
        }
      }

      const rawToken = crypto.randomBytes(32).toString('base64url');
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_device_tokens (
            device_id, role, token_hash, scopes_json, created_at_ms, rotated_at_ms, revoked_at_ms, last_used_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
          ON CONFLICT (device_id, role) DO UPDATE SET
            token_hash = excluded.token_hash,
            scopes_json = excluded.scopes_json,
            rotated_at_ms = excluded.rotated_at_ms,
            revoked_at_ms = NULL;`,
        )
        .run(
          cleanId,
          cleanRole,
          hashToken(rawToken),
          JSON.stringify(requestedScopes),
          existingToken?.createdAtMs ?? nowMs,
          nowMs,
          existingToken?.lastUsedAtMs ?? null,
        );

      this.#recordAudit({
        action: 'device.token.rotated',
        outcome: 'success',
        severity: 'medium',
        policyId: 'gateway.device-token',
        controlId: 'device.token.rotate',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
        attributes: { role: cleanRole, scope_count: requestedScopes.length },
      });

      const deliversTokenInBand = Boolean(
        authz.callerDeviceId && authz.callerDeviceId === cleanId,
      );

      return {
        ok: true,
        result: {
          deviceId: cleanId,
          role: cleanRole,
          ...(deliversTokenInBand ? { token: rawToken } : {}),
          scopes: requestedScopes,
          rotatedAtMs: nowMs,
          tokenDelivery: deliversTokenInBand ? 'in-band' : 'withheld-cross-device',
        },
      };
    });

    if (outcome.ok) {
      this.#invalidateClientsForDevice?.(cleanId, {
        role: cleanRole,
        reason: 'device-token-rotated',
      });
      queueMicrotask(() => {
        this.#disconnectClientsForDevice?.(cleanId, { role: cleanRole });
      });
    }
    return outcome;
  }

  revokeToken(
    input: { readonly deviceId: string; readonly role?: string },
    caller?: CockpitCallerContext | null,
  ): CockpitAdapterResult<{ deviceId: string; role: string; revokedAtMs: number }> {
    const cleanId = input.deviceId.trim();
    const cleanRole = (input.role ?? OPERATOR_ROLE).trim();
    if (!cleanId || !cleanRole) {
      return { ok: false, code: 'invalid_params', message: 'deviceId and role are required.' };
    }
    const authz = this.resolveCallerAuthz(caller);
    const nowMs = this.#now();

    const deny = (code: string, reason: string, scope?: string): CockpitAdapterResult<never> => {
      this.#recordAudit({
        action: 'device.token.revocation_denied',
        outcome: 'denied',
        severity: 'medium',
        policyId: 'gateway.device-token',
        controlId: 'device.token.revoke',
        reason,
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
        attributes: { role: cleanRole, ...(scope ? { scope } : {}) },
      });
      return { ok: false, code, message: 'Device token revocation denied.' };
    };

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{ deviceId: string; role: string; revokedAtMs: number }> => {
      if (authz.callerDeviceId && authz.callerDeviceId !== cleanId && !authz.isAdminCaller) {
        return deny('device_ownership_mismatch', 'device-ownership-mismatch');
      }
      if (!authz.isAdminCaller && cleanRole !== OPERATOR_ROLE) {
        return deny('role_management_requires_admin', 'role-management-requires-admin');
      }
      const device = this.#readPairedDevice(cleanId);
      if (!device) {
        return { ok: false, code: 'device_not_found', message: `Unknown deviceId: ${cleanId}` };
      }
      const existingToken = this.#readTokensForDevice(cleanId).get(cleanRole);
      if (!existingToken) {
        return { ok: false, code: 'token_not_found', message: `No token registered for role: ${cleanRole}` };
      }
      if (cleanRole === OPERATOR_ROLE) {
        const missing = resolveMissingRequestedScope({
          role: OPERATOR_ROLE,
          requestedScopes: existingToken.scopes,
          allowedScopes: authz.callerScopes,
        });
        if (missing) {
          return deny('caller_missing_scope', 'caller-missing-scope', missing);
        }
      }

      this.#db.db
        .prepare('UPDATE cockpit_device_tokens SET revoked_at_ms = ? WHERE device_id = ? AND role = ?;')
        .run(nowMs, cleanId, cleanRole);

      this.#recordAudit({
        action: 'device.token.revoked',
        outcome: 'success',
        severity: 'high',
        policyId: 'gateway.device-token',
        controlId: 'device.token.revoke',
        callerDeviceId: authz.callerDeviceId,
        targetDeviceId: cleanId,
        attributes: { role: cleanRole },
      });

      return {
        ok: true,
        result: {
          deviceId: cleanId,
          role: cleanRole,
          revokedAtMs: nowMs,
        },
      };
    });

    if (outcome.ok) {
      this.#invalidateClientsForDevice?.(cleanId, {
        role: cleanRole,
        reason: 'device-token-revoked',
      });
      queueMicrotask(() => {
        this.#disconnectClientsForDevice?.(cleanId, { role: cleanRole });
      });
    }
    return outcome;
  }

  verifyDeviceToken(params: {
    readonly deviceId: string;
    readonly token: string;
    readonly role: string;
    readonly scopes: readonly string[];
  }): { readonly ok: boolean; readonly reason?: string } {
    const verified = this.verifyAndResolveDeviceToken(params);
    if ('reason' in verified) return { ok: false, reason: verified.reason };
    return { ok: true };
  }

  verifyAndResolveDeviceToken(params: {
    readonly deviceId: string;
    readonly token: string;
    readonly role: string;
    readonly scopes: readonly string[];
  }):
    | {
        readonly ok: true;
        readonly deviceId: string;
        readonly role: string;
        readonly scopes: readonly string[];
      }
    | {
        readonly ok: false;
        readonly reason: string;
      } {
    const cleanId = params.deviceId.trim();
    const cleanRole = params.role.trim();
    if (!cleanId) return { ok: false, reason: 'device-missing' };
    if (!cleanRole) return { ok: false, reason: 'role-missing' };

    const device = this.#readPairedDevice(cleanId);
    if (!device) return { ok: false, reason: 'device-not-paired' };
    const entry = this.#readTokensForDevice(cleanId).get(cleanRole);
    if (!entry) return { ok: false, reason: 'token-missing' };
    if (entry.revokedAtMs !== null) return { ok: false, reason: 'token-revoked' };
    if (!safeEqualHexHash(params.token, entry.tokenHash)) {
      return { ok: false, reason: 'token-mismatch' };
    }
    if (!roleScopesAllow({ role: cleanRole, requestedScopes: entry.scopes, allowedScopes: device.approvedScopes })) {
      return { ok: false, reason: 'scope-mismatch' };
    }
    const requestedScopes = normalizeScopes(params.scopes);
    if (!roleScopesAllow({ role: cleanRole, requestedScopes, allowedScopes: entry.scopes })) {
      return { ok: false, reason: 'scope-mismatch' };
    }

    const nowMs = this.#now();
    this.#db.db
      .prepare('UPDATE cockpit_device_tokens SET last_used_at_ms = ? WHERE device_id = ? AND role = ?;')
      .run(nowMs, cleanId, cleanRole);
    this.#db.db
      .prepare('UPDATE cockpit_device_paired SET last_seen_at_ms = ? WHERE device_id = ?;')
      .run(nowMs, cleanId);

    return {
      ok: true,
      deviceId: cleanId,
      role: cleanRole,
      scopes: entry.scopes,
    };
  }

  listAuditEvents(limit = 50): Array<{
    readonly id: string;
    readonly action: string;
    readonly outcome: string;
    readonly severity: string;
    readonly policyId: string;
    readonly controlId: string;
    readonly reason: string | null;
    readonly callerDeviceId: string | null;
    readonly targetDeviceId: string | null;
    readonly attributes: Record<string, unknown>;
    readonly createdAtMs: number;
  }> {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_device_audit ORDER BY created_at_ms DESC LIMIT ?;')
      .all(Math.max(1, Math.min(200, limit))) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      outcome: String(row.outcome),
      severity: String(row.severity),
      policyId: String(row.policy_id),
      controlId: String(row.control_id),
      reason: row.reason === null || row.reason === undefined ? null : String(row.reason),
      callerDeviceId:
        row.caller_device_id === null || row.caller_device_id === undefined
          ? null
          : String(row.caller_device_id),
      targetDeviceId:
        row.target_device_id === null || row.target_device_id === undefined
          ? null
          : String(row.target_device_id),
      attributes: JSON.parse(String(row.attributes_json)) as Record<string, unknown>,
      createdAtMs: Number(row.created_at_ms),
    }));
  }

  #pruneExpiredPending(nowMs: number): void {
    this.#db.db.prepare('DELETE FROM cockpit_device_pending WHERE expires_at_ms <= ?;').run(nowMs);
  }

  #readAllPending(): PendingDevicePairing[] {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_device_pending ORDER BY ts DESC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map((row) => this.#pendingFromRow(row));
  }

  #readPendingById(requestId: string): PendingDevicePairing | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_device_pending WHERE request_id = ?;')
      .get(requestId) as Record<string, unknown> | undefined;
    return row ? this.#pendingFromRow(row) : null;
  }

  #pendingFromRow(row: Record<string, unknown>): PendingDevicePairing {
    return {
      requestId: String(row.request_id),
      deviceId: String(row.device_id),
      publicKey: String(row.public_key),
      ...(row.platform !== null && row.platform !== undefined ? { platform: String(row.platform) } : {}),
      role: String(row.role),
      roles: JSON.parse(String(row.roles_json)) as string[],
      scopes: JSON.parse(String(row.scopes_json)) as string[],
      isRepair: Number(row.is_repair) === 1,
      ts: Number(row.ts),
    };
  }

  #readAllPaired(): StoredPairedRow[] {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_device_paired ORDER BY approved_at_ms DESC;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map((row) => this.#pairedFromRow(row));
  }

  #readPairedDevice(deviceId: string): StoredPairedRow | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_device_paired WHERE device_id = ?;')
      .get(deviceId) as Record<string, unknown> | undefined;
    return row ? this.#pairedFromRow(row) : null;
  }

  #pairedFromRow(row: Record<string, unknown>): StoredPairedRow {
    return {
      deviceId: String(row.device_id),
      publicKey: String(row.public_key),
      platform: row.platform === null || row.platform === undefined ? null : String(row.platform),
      operatorLabel:
        row.operator_label === null || row.operator_label === undefined ? null : String(row.operator_label),
      role: String(row.role),
      roles: JSON.parse(String(row.roles_json)) as string[],
      scopes: JSON.parse(String(row.scopes_json)) as string[],
      approvedScopes: JSON.parse(String(row.approved_scopes_json)) as string[],
      createdAtMs: Number(row.created_at_ms),
      approvedAtMs: Number(row.approved_at_ms),
      lastSeenAtMs:
        row.last_seen_at_ms === null || row.last_seen_at_ms === undefined
          ? null
          : Number(row.last_seen_at_ms),
    };
  }

  #readTokensForDevice(deviceId: string): Map<string, StoredTokenRow> {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_device_tokens WHERE device_id = ? ORDER BY role ASC;')
      .all(deviceId) as unknown as Record<string, unknown>[];
    const map = new Map<string, StoredTokenRow>();
    for (const row of rows) {
      const tokenRow: StoredTokenRow = {
        deviceId: String(row.device_id),
        role: String(row.role),
        tokenHash: String(row.token_hash),
        scopes: JSON.parse(String(row.scopes_json)) as string[],
        createdAtMs: Number(row.created_at_ms),
        rotatedAtMs:
          row.rotated_at_ms === null || row.rotated_at_ms === undefined
            ? null
            : Number(row.rotated_at_ms),
        revokedAtMs:
          row.revoked_at_ms === null || row.revoked_at_ms === undefined
            ? null
            : Number(row.revoked_at_ms),
        lastUsedAtMs:
          row.last_used_at_ms === null || row.last_used_at_ms === undefined
            ? null
            : Number(row.last_used_at_ms),
      };
      map.set(tokenRow.role, tokenRow);
    }
    return map;
  }

  #deviceHasNonOperatorRole(device: StoredPairedRow): boolean {
    if (device.role !== OPERATOR_ROLE || device.roles.some((r) => r !== OPERATOR_ROLE)) {
      return true;
    }
    const tokens = this.#readTokensForDevice(device.deviceId);
    for (const role of tokens.keys()) {
      if (role !== OPERATOR_ROLE) return true;
    }
    return false;
  }

  #redactPairedDevice(
    device: StoredPairedRow,
    tokensMap: Map<string, StoredTokenRow>,
    connected?: boolean,
  ): RedactedPairedDevice {
    const tokens: Record<string, DeviceTokenSummary> = {};
    for (const [role, entry] of tokensMap.entries()) {
      tokens[role] = {
        role: entry.role,
        scopes: [...entry.scopes],
        createdAtMs: entry.createdAtMs,
        ...(entry.rotatedAtMs !== null ? { rotatedAtMs: entry.rotatedAtMs } : {}),
        ...(entry.revokedAtMs !== null ? { revokedAtMs: entry.revokedAtMs } : {}),
        ...(entry.lastUsedAtMs !== null ? { lastUsedAtMs: entry.lastUsedAtMs } : {}),
      };
    }
    return {
      deviceId: device.deviceId,
      publicKey: device.publicKey,
      ...(device.platform ? { platform: device.platform } : {}),
      ...(device.operatorLabel ? { operatorLabel: device.operatorLabel } : {}),
      role: device.role,
      roles: [...device.roles],
      scopes: [...device.scopes],
      createdAtMs: device.createdAtMs,
      approvedAtMs: device.approvedAtMs,
      ...(device.lastSeenAtMs !== null ? { lastSeenAtMs: device.lastSeenAtMs } : {}),
      ...(connected !== undefined ? { connected } : {}),
      tokens,
    };
  }

  #recordAudit(input: {
    readonly action: string;
    readonly outcome: 'success' | 'denied';
    readonly severity: 'low' | 'medium' | 'high';
    readonly policyId: string;
    readonly controlId: string;
    readonly reason?: string;
    readonly callerDeviceId: string | null;
    readonly targetDeviceId?: string;
    readonly attributes?: Record<string, unknown>;
  }): void {
    const nowMs = this.#now();
    const id = `aud-${crypto.randomUUID()}`;
    const attributes = input.attributes ?? {};
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_device_audit (
          id, action, outcome, severity, policy_id, control_id, reason,
          caller_device_id, target_device_id, attributes_json, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        id,
        input.action,
        input.outcome,
        input.severity,
        input.policyId,
        input.controlId,
        input.reason ?? null,
        input.callerDeviceId,
        input.targetDeviceId ?? null,
        JSON.stringify(attributes),
        nowMs,
      );
    this.#sendEvent?.('device.security.audit', {
      id,
      action: input.action,
      outcome: input.outcome,
      severity: input.severity,
      policyId: input.policyId,
      controlId: input.controlId,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.targetDeviceId ? { targetDeviceId: input.targetDeviceId } : {}),
      createdAtMs: nowMs,
    });
  }
}
