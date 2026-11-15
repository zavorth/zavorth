import * as http from 'http';
import type { Socket } from 'net';
import {
  type OperationsReportOverviewReaders,
} from '../../domain/surface/application/OperationsReportService.js';
import { initializeZavorthControlService } from '../../domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceComposition.js';

import { config } from '../../shared/config/index.js';
import { LogRepository } from '../../shared/infrastructure/storage/LogRepository.js';
import type { BroadcastCapableGateway } from '../../domain/channels/application/services/ZavorthChannelActionService.js';
import type {
  SlackWebhookGatewayLike,
  InstagramWebhookGatewayLike,
  TeamsWebhookGatewayLike,
  WhatsAppWebhookGatewayLike,
} from '../../domain/gateway/application/ZavorthControlCoreRouteService.js';

import type { WebAppRuntime } from '../../domain/surface/application/WebAppService.js';
import {
  attachChatRuntime as attachChatRuntimeHelper,
  attachChannelBroadcastGateways as attachChannelBroadcastGatewaysHelper,
  attachChannelIngressGateways as attachChannelIngressGatewaysHelper,
  getClassicZavorthControlHtml as getClassicZavorthControlHtmlHelper,
  handleOperationsActionRequest as handleOperationsActionRequestHelper,
  routeRequest as routeRequestHelper,
  type ZavorthControlFacadeCompat,
  type ZavorthControlGatewayMapCompat,
  type ZavorthControlRuntimeCompat,
} from '../../domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceHelpers.js';

import {
  startZavorthControlService,
  stopZavorthControlService,
  type ZavorthControlServerService,
} from '../../domain/surface/presentation/zavorthControl/zavorthControl-service/ZavorthControlServiceServerLifecycle.js';
import type { ZavorthControlOperationsOverviewReaderBridgeService } from '../../domain/surface/presentation/zavorthControl/ZavorthControlOperationsOverviewReaderBridgeService.js';

type ZavorthControlServiceFacade = ZavorthControlFacadeCompat & {
  operationsOverviewBridge: ZavorthControlOperationsOverviewReaderBridgeService;
};

export type ChannelIngressGatewayLike =
  | SlackWebhookGatewayLike
  | InstagramWebhookGatewayLike
  | TeamsWebhookGatewayLike
  | WhatsAppWebhookGatewayLike;

/**
 * Channel-keyed ingress registry. New webhook-capable surfaces attach through the
 * same map; the control service never needs a new field per channel.
 */
export type ChannelIngressGateways = Partial<Record<string, ChannelIngressGatewayLike>>;

export class ZavorthControlService {
  private server: http.Server | null = null;
  private readonly openSockets = new Set<Socket>();
  private stopping: Promise<void> | null = null;
  private host = config.zavorthWebHost;
  private port = config.zavorthWebPort;
  private readonly runtimeStateFile = config.zavorthControlRuntimeStateFile;
  private isRunning = false;

  constructor(
    private logRepo: LogRepository,
    deps: Record<string, unknown> = {},
  ) {
    initializeZavorthControlService(this as unknown as ZavorthControlFacadeCompat, logRepo, deps);
  }

  public attachChatRuntime(runtime: WebAppRuntime): void {
    attachChatRuntimeHelper(this as unknown as ZavorthControlFacadeCompat, runtime as unknown as ZavorthControlRuntimeCompat);
  }

  public attachChannelBroadcastGateways(
    gateways: Partial<Record<string, BroadcastCapableGateway | null | undefined>>,
  ): void {
    attachChannelBroadcastGatewaysHelper(this as unknown as ZavorthControlFacadeCompat, gateways as unknown as ZavorthControlGatewayMapCompat);
  }

  public attachChannelIngressGateways(gateways: ChannelIngressGateways): void {
    attachChannelIngressGatewaysHelper(this as unknown as ZavorthControlFacadeCompat, gateways as unknown as ZavorthControlGatewayMapCompat);
  }

  public getUrl(): string {
    const displayHost = this.host === '0.0.0.0' ? '127.0.0.1' : this.host;
    return `http://${displayHost}:${this.port}`;
  }

  public getPublicApiBaseUrl(): string | null {
    return this.getPublicBaseUrl();
  }

  public getPublicBaseUrl(): string | null {
    return (this as unknown as ZavorthControlFacadeCompat).httpSupport.normalizeUrl(config.zavorthPublicBaseUrl || '');
  }

  public getOperationsOverviewReaders(): OperationsReportOverviewReaders {
    return (this as unknown as ZavorthControlServiceFacade).operationsOverviewBridge.buildReaders();
  }

  public async start(): Promise<string> {
    return startZavorthControlService(this as unknown as ZavorthControlServerService);
  }

  public stop(): void {
    void this.stopAsync();
  }

  public async stopAsync(): Promise<void> {
    return stopZavorthControlService(this as unknown as ZavorthControlServerService);
  }

  private async routeRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    await routeRequestHelper(this as unknown as ZavorthControlFacadeCompat, req, res);
  }

  private async handleOperationsActionRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    await handleOperationsActionRequestHelper(this as unknown as ZavorthControlFacadeCompat, req, res);
  }

  private async getClassicZavorthControlHtml(): Promise<string> {
    return getClassicZavorthControlHtmlHelper(this as unknown as ZavorthControlFacadeCompat);
  }
}

