import { TelemetryLedgerService } from '../telemetry/TelemetryLedgerService.js';
import type {
  TelemetryLedgerRecord,
  UsageActivityDashboardPayload,
} from '../../contracts/telemetry/TelemetryLedgerContract.js';

export class DesktopUsageActivityBridgeService {
  private readonly ledger: TelemetryLedgerService;

  constructor(ledger?: TelemetryLedgerService | null) {
    this.ledger = ledger || TelemetryLedgerService.getInstance();
  }

  public async getDashboardPayload(): Promise<UsageActivityDashboardPayload> {
    return this.ledger.getDashboardPayload();
  }

  public async recordTurn(record: Omit<TelemetryLedgerRecord, 'id'>): Promise<void> {
    await this.ledger.recordTurn(record);
  }
}
