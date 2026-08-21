import type { SystemSupervisorActionRecord, SystemSupervisorCapability } from '../../contracts/SystemSupervisorContract.js';
import { AutomaticBrowserTool } from '../../mcp/tools/AutomaticBrowserTool.js';
import { ZavorthPublicTunnelService } from '../ZavorthPublicTunnelService.js';
import { SupervisedExecutionGatewayService } from '../SupervisedExecutionGatewayService.js';

export type SystemSupervisorSmokeItemStatus = 'passed' | 'failed' | 'skipped';
export type SystemSupervisorSmokeStatus = 'running' | 'passed' | 'failed' | 'skipped';

export type SystemSupervisorSmokeCapability = Extract<
  SystemSupervisorCapability,
  'browser.control' | 'network.tunnel' | 'wsl.exec' | 'docker.exec'
>;

export type SystemSupervisorSmokeItem = {
  capability: SystemSupervisorSmokeCapability;
  status: SystemSupervisorSmokeItemStatus;
  actionId: string | null;
  runtimeTarget: string | null;
  summary: string;
  detail: string | null;
  error: string | null;
  operatorNextStep: string | null;
};

export type SystemSupervisorSmokeReport = {
  startedAt: string;
  finishedAt: string | null;
  status: SystemSupervisorSmokeStatus;
  ok: boolean;
  command: string;
  summary: string;
  probeUrl: string | null;
  items: SystemSupervisorSmokeItem[];
  error: string | null;
  file: string;
};

export type BrowserToolLike = Pick<AutomaticBrowserTool, 'handleToolCall' | 'diagnose' | 'shutdown'>;
export type TunnelServiceLike = Pick<ZavorthPublicTunnelService, 'readStatus' | 'ensureStarted' | 'stop'>;
export type SmokeGatewayLike = Pick<SupervisedExecutionGatewayService, 'execute' | 'rollbackAction'>;

export type ProbeServer = {
  url: string;
  close: () => Promise<void>;
};

export type ExecuteSmokeActionInput = {
  capability: SystemSupervisorCapability;
  profile: 'trusted' | 'dangerous';
  autonomyLevel: 3 | 4 | 5;
  approved: boolean;
  timeoutMs: number;
  objective: string;
  command: string;
};

export type ExecuteSmokeAction = (
  input: ExecuteSmokeActionInput,
) => Promise<SystemSupervisorActionRecord>;

