import { Monitor } from '../../observability/monitoring/Monitor.js';
import { LogRepository } from '../../../shared/infrastructure/storage/LogRepository.js';
import {
  OperationsHealthService,
  type OperationsHealthSnapshot,
} from '../../observability/application/OperationsHealthService.js';
import { OperationsCockpitSnapshotComposer } from '../../observability/infrastructure/operations-cockpit/OperationsCockpitSnapshotComposer.js';

import type {
  OperationsCockpitRuntime,
  OperationsCockpitSnapshot,
  RuntimeStats,
} from '../../observability/infrastructure/operations-cockpit/OperationsCockpitTypes.js';

export type {
  CockpitAction,
  CockpitAlert,
  CockpitStatus,
  OperationsCockpitRuntime,
  OperationsCockpitSnapshot,
  RuntimeStats,
} from '../../observability/infrastructure/operations-cockpit/OperationsCockpitTypes.js';

export type OperationsDashboardSnapshot = OperationsCockpitSnapshot;
export type OperationsDashboardRuntime = OperationsCockpitRuntime;

export class OperationsDashboardService {
  private readonly now: () => Date;
  private readonly statsProvider: () => RuntimeStats;
  private readonly operationsHealth: OperationsHealthService;
  private readonly composer: OperationsCockpitSnapshotComposer;

  constructor(
    private readonly logRepo: LogRepository,
    deps: {
      operationsHealthService?: OperationsHealthService;
    } = {},
    runtime: OperationsCockpitRuntime = {},
  ) {
    this.now = runtime.now || (() => new Date());
    this.statsProvider =
      runtime.statsProvider ||
      (() => new Monitor(this.logRepo).getHealthStats() as RuntimeStats);
    this.operationsHealth = deps.operationsHealthService || new OperationsHealthService(this.logRepo);
    this.composer = new OperationsCockpitSnapshotComposer({ now: this.now });
  }

  public readSnapshot(): OperationsCockpitSnapshot {
    return this.readSnapshotLive();
  }

  public readSnapshotFast(): OperationsCockpitSnapshot {
    const operations =
      typeof this.operationsHealth.readSnapshotFast === 'function'
        ? this.operationsHealth.readSnapshotFast() as unknown as OperationsHealthSnapshot
        : this.operationsHealth.readSnapshot() as unknown as OperationsHealthSnapshot;
    return this.composeSnapshot(operations);
  }

  public readSnapshotLive(): OperationsCockpitSnapshot {
    const operations =
      typeof this.operationsHealth.readSnapshotLive === 'function'
        ? this.operationsHealth.readSnapshotLive() as unknown as OperationsHealthSnapshot
        : this.operationsHealth.readSnapshot() as unknown as OperationsHealthSnapshot;
    return this.composeSnapshot(operations);
  }

  private composeSnapshot(operations: OperationsHealthSnapshot): OperationsCockpitSnapshot {
    return this.composer.composeSnapshot(operations, this.statsProvider());
  }
}

export { OperationsDashboardService as OperationsCockpitService };

