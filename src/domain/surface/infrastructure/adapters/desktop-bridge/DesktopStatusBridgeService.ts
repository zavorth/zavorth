import type { ZavorthControlContractAdapterService } from '../../../../../application/services/ZavorthControlContractAdapterService.js';
import type { CanonicalPublicApiService } from '../../../../../api/public/CanonicalPublicApiService.js';
import type { ZavorthControlContractAdapterSnapshot } from '../../../../../contracts/runtime/ZavorthControlContractAdapterContract.js';

export interface DesktopStatusPayload {
  readonly ok: boolean;
  readonly status: 'ok' | 'degraded' | 'error';
  readonly version: string;
  readonly contractVersion: string;
  readonly runtime: string;
  readonly uptime: number;
  readonly install_id: string;
  readonly auth_required: boolean;
  readonly ready: boolean;
  readonly channelsCount: number;
  readonly providersCount: number;
  readonly activeTurnsCount?: number;
  readonly data: ZavorthControlContractAdapterSnapshot | null;
}

export class DesktopStatusBridgeService {
  constructor(
    private readonly controlContractAdapter?: ZavorthControlContractAdapterService | null,
    private readonly publicApi?: CanonicalPublicApiService | null,
  ) {}

  public async getStatus(): Promise<DesktopStatusPayload> {
    let snapshot: ZavorthControlContractAdapterSnapshot | null = null;

    if (this.controlContractAdapter) {
      try {
        snapshot = await this.controlContractAdapter.buildSnapshot();
      } catch {
        snapshot = null;
      }
    }

    const channelsCount = snapshot?.channels?.entries?.length ?? (this.publicApi ? this.publicApi.readChannels({ selectedId: null }).entries.length : 0);
    const providersCount = snapshot?.providers?.providers?.length ?? (this.publicApi ? this.publicApi.readProviders({ includeAdvanced: false, selectedTarget: null }).providers.length : 0);

    return {
      ok: true,
      status: 'ok',
      version: '2.0.0',
      contractVersion: '2.0.0',
      runtime: 'zavorth-native',
      uptime: Math.floor(process.uptime()),
      install_id: 'zavorth-native-harness',
      auth_required: false,
      ready: true,
      channelsCount,
      providersCount,
      data: snapshot,
    };
  }

  public async getHealth(): Promise<{ readonly ok: boolean; readonly status: 'ok'; readonly uptime: number }> {
    return {
      ok: true,
      status: 'ok',
      uptime: Math.floor(process.uptime()),
    };
  }
}
