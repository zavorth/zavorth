import fs from 'fs';
import {
  ResidentDeploymentService,
  type ResidentProvider,
  type ResidentStatus,
  type ResidentStatusSnapshot,
} from '../../../../domain/execution/resident/ResidentDeploymentService.js';
import type { Persona } from '../agent/roster/PersonaContract.js';
import { PersonaRegistryService } from '../agent/roster/PersonaRegistryService.js';
import { getSentinelHarness } from '../../../../domain/security/sentinel/SentinelHarnessComposition.js';
import { publishObservation } from '../../../../domain/security/sentinel/SentinelObservationBus.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';
import { normalizeText, result } from './ZavorthActionHandlersCore.js';

/**
 * Canonical status category for the 24/7 resident mode. `'daemon'` is accepted
 * as an alias argument but is always normalized to `'resident'`.
 */
export type ZavorthResidentActionCategory = 'resident';

/**
 * Conversational status of the resident mode.
 *
 * Honest mapping from `ResidentDeploymentService` (`ResidentStatus`):
 * - `live-resident` -> `active`
 * - `local`         -> `active`
 * - `hibernated`    -> `hibernated`
 * - `not-installed` -> `offline`
 *
 * `'recovering'` is part of the typed contract for forward compatibility
 * (e.g. an observed wake-on-demand transition), but no current source state
 * maps to it — see `mapResidentStatusToActionStatus`.
 */
export type ZavorthResidentActionStatus = 'active' | 'hibernated' | 'recovering' | 'offline';

export type ZavorthResidentSentinelStatus = {
  state: 'not-started' | 'starting' | 'listening' | 'degraded' | 'stopped' | 'unknown';
  mode: 'in-process-supervisor' | 'out-of-process-supervisor' | 'unknown';
};

/** Structural port over `ResidentDeploymentService` (read-only surface). */
export type ZavorthResidentStatusSource = {
  getResidentStatus(): ResidentStatusSnapshot;
  getDaemonStateFile(): string;
};

/** Structural port over `PersonaRegistryService` (read-only surface). */
export type ZavorthResidentPersonaSource = {
  initialize(): Promise<void>;
  listPersonas(filter?: { passiveOnly?: boolean; activeOnly?: boolean }): Array<Pick<Persona, 'id' | 'passiveInspectionEnabled'>>;
};

export type ZavorthResidentActivePersonas = {
  /** Count of registered non-passive (`activeOnly`) personas. */
  count: number;
  ids: string[];
  source: 'persona-registry/activeOnly';
};

export type ZavorthResidentStatusPayload = {
  category: ZavorthResidentActionCategory;
  /** Raw category argument received from the caller, when one was provided. */
  requestedCategory: string | null;
  status: ZavorthResidentActionStatus;
  /** Daemon process id, when a live daemon pid is recorded. */
  pid: number | null;
  /** Continuous activity derived from the daemon `startedAt` marker; null when unknown. */
  uptimeMs: number | null;
  startedAt: string | null;
  activePersonas: ZavorthResidentActivePersonas;
  /** True when the out-of-process sentinel supervisor is attached to this runtime. */
  sentinelAttached: boolean;
  sentinel: ZavorthResidentSentinelStatus;
  /** Raw `ResidentStatus` from `ResidentDeploymentService` — nothing is lost in the mapping. */
  residentStatus: ResidentStatus;
  provider: ResidentProvider | null;
  alive: boolean;
  heartbeat: {
    lastHeartbeatAt: string | null;
    ageMs: number | null;
    verified: boolean;
  };
  /** Honest provenance/limitation notes for the conversational formatter. */
  notes: string[];
};

/** Injectable runtime for deterministic tests and alternative compositions. */
export type ZavorthResidentActionRuntime = {
  now?: () => Date;
  residentService?: ZavorthResidentStatusSource | null;
  personaRegistry?: ZavorthResidentPersonaSource | null;
  readSentinelStatus?: (() => ZavorthResidentSentinelStatus) | null;
};

const CATEGORY_CANONICAL: ZavorthResidentActionCategory = 'resident';
const CATEGORY_ALIASES = new Set(['resident', 'daemon']);

const STATUS_MAPPING_NOTE =
  "status maps ResidentDeploymentService states honestly: live-resident/local -> active, hibernated -> hibernated, not-installed -> offline; 'recovering' is reserved and no current source emits it.";
const PERSONAS_NOTE =
  'activePersonas counts registered non-passive personas (PersonaRegistryService activeOnly); per-process persona liveness is not tracked by the resident daemon.';
const SENTINEL_NOTE =
  'sentinelAttached reflects this runtime SentinelHarnessComposition binding; a sentinel started in-process by ZavorthResidentDaemon is not visible to that reader.';

/**
 * Pure, exhaustive mapping from the honest `ResidentStatus` subset exposed by
 * `ResidentDeploymentService` to the conversational `ZavorthResidentActionStatus`.
 * `'recovering'` is never produced today (documented contract reservation).
 */
export function mapResidentStatusToActionStatus(residentStatus: ResidentStatus): ZavorthResidentActionStatus {
  switch (residentStatus) {
    case 'live-resident':
    case 'local':
      return 'active';
    case 'hibernated':
      return 'hibernated';
    case 'not-installed':
      return 'offline';
  }
}

function readDefaultSentinelStatus(): ZavorthResidentSentinelStatus {
  try {
    const status = getSentinelHarness().getStatus();
    return { state: status.state, mode: status.mode };
  } catch {
    return { state: 'unknown', mode: 'unknown' };
  }
}

function readStartedAt(daemonStateFile: string): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(daemonStateFile, 'utf8')) as { startedAt?: unknown };
    return typeof raw.startedAt === 'string' && raw.startedAt ? raw.startedAt : null;
  } catch {
    return null;
  }
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

async function readActivePersonas(
  registry: ZavorthResidentPersonaSource,
): Promise<{ personas: ZavorthResidentActivePersonas; error: string | null }> {
  try {
    await registry.initialize();
    const ids = registry
      .listPersonas({ activeOnly: true })
      .map((persona) => persona.id)
      .filter(Boolean);
    return {
      personas: { count: ids.length, ids, source: 'persona-registry/activeOnly' },
      error: null,
    };
  } catch (error: unknown) {
    return {
      personas: { count: 0, ids: [], source: 'persona-registry/activeOnly' },
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Status handler factory for the `resident.status` action (category 'resident',
 * alias 'daemon'). Reads the canonical `ResidentDeploymentService` state plus
 * the persisted daemon `startedAt` marker; never instantiates or mutates the
 * daemon itself. All dependencies are injectable for deterministic tests.
 */
export function createResidentStatusHandler(runtime: ZavorthResidentActionRuntime | null | undefined = {}) {
  return async function residentStatusHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
    const now = runtime?.now || (() => new Date());

    if (input.operation === 'action.apply') {
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: 'Resident mode status is read-only.',
        lines: ['This action only reads resident daemon status; use action.status or action.preview.'],
      });
    }
    if (input.operation !== 'action.status' && input.operation !== 'action.preview') {
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: `Unsupported operation for ${input.actionId}.`,
        lines: [`Unsupported operation: ${input.operation}`],
      });
    }

    const requestedCategory = normalizeText(input.args.category).toLowerCase() || null;
    const notes: string[] = [STATUS_MAPPING_NOTE, PERSONAS_NOTE, SENTINEL_NOTE];
    if (requestedCategory && !CATEGORY_ALIASES.has(requestedCategory)) {
      notes.push(`requestedCategory "${requestedCategory}" is not resident/daemon; canonical category "${CATEGORY_CANONICAL}" was used.`);
    }

    const residentService = runtime?.residentService || new ResidentDeploymentService({ projectRoot: input.root, now });
    const snapshot = residentService.getResidentStatus();
    const status = mapResidentStatusToActionStatus(snapshot.status);

    const startedAt = readStartedAt(residentService.getDaemonStateFile());
    let uptimeMs: number | null = null;
    if (status === 'active' && startedAt) {
      const startedAtMs = Date.parse(startedAt);
      if (Number.isFinite(startedAtMs)) {
        uptimeMs = Math.max(0, now().getTime() - startedAtMs);
      }
    }
    if (status === 'active' && !startedAt) {
      notes.push('uptimeMs is null: the persisted daemon state has no startedAt marker to derive it from.');
    }

    const registry = runtime?.personaRegistry || new PersonaRegistryService({ autoSeedDefaults: false });
    const { personas, error: personaError } = await readActivePersonas(registry);
    if (personaError) {
      notes.push(`persona registry unavailable: ${personaError}`);
    }

    const sentinel = runtime?.readSentinelStatus ? runtime.readSentinelStatus() : readDefaultSentinelStatus();
    const sentinelAttached = sentinel.state === 'listening' && sentinel.mode === 'out-of-process-supervisor';

    // The report already says whether isolation holds. Publishing the negative
    // case is what makes it observable: an agent running its security authority
    // inside its own process is a condition worth a record, not only a line of
    // prose in a status payload.
    if (!sentinelAttached) {
      publishObservation({
        category: 'security',
        kind: 'sentinel-not-isolated',
        summary: `sentinel is not isolated: state=${sentinel.state} mode=${sentinel.mode}`,
        detail: { state: sentinel.state, mode: sentinel.mode, residentStatus: snapshot.status },
      });
    }

    const payload: ZavorthResidentStatusPayload = {
      category: CATEGORY_CANONICAL,
      requestedCategory,
      status,
      pid: snapshot.pid,
      uptimeMs,
      startedAt,
      activePersonas: personas,
      sentinelAttached,
      sentinel,
      residentStatus: snapshot.status,
      provider: snapshot.provider,
      alive: snapshot.alive,
      heartbeat: {
        lastHeartbeatAt: snapshot.lastHeartbeatAt,
        ageMs: snapshot.heartbeatAgeMs,
        verified: snapshot.verifiedHeartbeat,
      },
      notes,
    };

    const summary = status === 'active'
      ? `Resident mode is active (running as ${snapshot.status}${snapshot.provider ? ` via ${snapshot.provider}` : ''}).`
      : status === 'hibernated'
        ? 'Resident mode is hibernated — the daemon is sleeping and wakes on channel demand.'
        : status === 'recovering'
          ? 'Resident mode is recovering.'
          : 'Resident mode is offline — no resident or local daemon is running.';

    const personaLine = personas.count > 0
      ? `Active personas: ${personas.count} — ${personas.ids.join(', ')}`
      : 'Active personas: 0';

    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: input.operation === 'action.preview' ? 'preview' : 'ok',
      summary,
      lines: [
        `Status: ${status} (raw: ${snapshot.status})`,
        `PID: ${snapshot.pid ?? 'none'}`,
        uptimeMs !== null ? `Uptime: ${formatDuration(uptimeMs)} (${uptimeMs} ms)` : 'Uptime: unknown',
        personaLine,
        `Sentinel supervisor: ${sentinelAttached ? 'attached (out-of-process, listening)' : `not attached (state: ${sentinel.state}, mode: ${sentinel.mode})`}`,
        `Heartbeat: ${snapshot.verifiedHeartbeat ? 'verified' : 'unverified'}${snapshot.heartbeatAgeMs !== null ? `, ${formatDuration(snapshot.heartbeatAgeMs)} ago` : ''}`,
      ],
      data: payload,
    });
  };
}

/** Default handler wired into the catalog: real services, real clock. */
export const residentStatusHandler = createResidentStatusHandler();
