import { createExecutionCorrelation } from '../runtime/ExecutionLifecycleContract.js';
import type {
  ActionRequest,
  ActionResult,
  SnapshotRequest,
  SnapshotResult,
} from './InternalBoundaryContract.js';
import { logger } from '../../logger.js';

export type ControlPlaneActionExecution = {
  ok?: boolean;
  status?: 'ok' | 'blocked' | 'error';
  summary: string;
  data?: unknown;
  metadata?: Record<string, unknown>;
};

export type InternalControlPlaneDescriptor = {
  id: string;
  label: string;
  buildSnapshot: (request: SnapshotRequest) => unknown | Promise<unknown>;
  renderReport?: (request: SnapshotRequest) => string | Promise<string>;
  executeAction?: (request: ActionRequest) => ControlPlaneActionExecution | Promise<ControlPlaneActionExecution>;
};

export interface InternalControlPlaneApiPort {
  registerPlane(plane: InternalControlPlaneDescriptor): void;
  listPlanes(): Array<{ id: string; label: string }>;
  readSnapshot<T = unknown>(request: Partial<SnapshotRequest> & { planeId: string }): Promise<SnapshotResult<T>>;
  executeAction(request: Partial<ActionRequest> & { planeId: string; action: string }): Promise<ActionResult>;
}

export function createDefaultInternalControlPlaneApi(deps: { planes?: InternalControlPlaneDescriptor[] } = {}): InternalControlPlaneApiPort {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire === 'function') {
    try {
      const { InternalControlPlaneApiService } = dynamicRequire('../../api/internal/InternalControlPlaneApiService.js') as {
        InternalControlPlaneApiService: new (d?: { planes?: InternalControlPlaneDescriptor[] }) => InternalControlPlaneApiPort;
      };
      return new InternalControlPlaneApiService(deps);
    } catch (error) { logger.debug('Degrade to embedded in-memory registry if API layer is unavailable in this environment', error); }
  }

  const planes = new Map<string, InternalControlPlaneDescriptor>();
  for (const plane of deps.planes || []) {
    planes.set(plane.id, plane);
  }

  return {
    registerPlane: (plane: InternalControlPlaneDescriptor) => {
      planes.set(plane.id, plane);
    },
    listPlanes: () => {
      return Array.from(planes.values()).map((p) => ({ id: p.id, label: p.label }));
    },
    readSnapshot: async <T = unknown>(request: Partial<SnapshotRequest> & { planeId: string }): Promise<SnapshotResult<T>> => {
      const plane = planes.get(request.planeId);
      if (!plane) {
        throw new Error(`Control plane not found: ${request.planeId}`);
      }
      const data = await plane.buildSnapshot(request as SnapshotRequest);
      return {
        ok: true,
        planeId: request.planeId,
        status: 'ok',
        summary: `Snapshot for ${request.planeId}`,
        data: data as T,
        correlation: createExecutionCorrelation({
          runId: 'default-run',
          sessionId: request.profile || null,
        }),
        error: null,
        metadata: {},
      };
    },
    executeAction: async (request: Partial<ActionRequest> & { planeId: string; action: string }): Promise<ActionResult> => {
      const plane = planes.get(request.planeId);
      if (!plane || !plane.executeAction) {
        throw new Error(`Control plane action not supported: ${request.planeId}/${request.action}`);
      }
      const execution = await plane.executeAction(request as ActionRequest);
      return {
        ok: execution.ok !== false,
        planeId: request.planeId,
        actionId: request.action,
        status: execution.status || 'ok',
        summary: execution.summary,
        data: execution.data ?? null,
        correlation: createExecutionCorrelation({
          runId: 'default-run',
          sessionId: request.profile || null,
        }),
        error: null,
        metadata: execution.metadata || {},
      };
    },
  };
}
