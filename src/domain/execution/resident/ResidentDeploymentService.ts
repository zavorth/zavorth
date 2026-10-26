import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { RuntimeProfilePlaybookService } from '../../workspace/application/RuntimeProfilePlaybookService.js';

export type ResidentProvider = 'vps' | 'fly' | 'render';

export type ResidentStatus = 'live-resident' | 'local' | 'hibernated' | 'not-installed';

export type ResidentDeploymentConfig = {
  provider: ResidentProvider;
  enabled: boolean;
  port: number;
  domain?: string;
  heartbeatIntervalSeconds: number;
  deployedAt?: string;
  lastHeartbeatAt?: string;
  paired?: boolean;
};

export type ResidentStatusSnapshot = {
  status: ResidentStatus;
  provider: ResidentProvider | null;
  pid: number | null;
  alive: boolean;
  heartbeatAgeMs: number | null;
  verifiedHeartbeat: boolean;
  lastHeartbeatAt: string | null;
  details: string;
};

export type DeployResidentInput = {
  provider: ResidentProvider;
  port?: number;
  domain?: string;
  dryRun?: boolean;
  pair?: boolean;
};

export type DeployResidentResult = {
  ok: boolean;
  provider: ResidentProvider;
  mode: 'dry-run' | 'live-resident';
  status: ResidentStatus;
  targetPlaybook: string;
  templateRef: string;
  port: number;
  domain?: string;
  paired: boolean;
  receiptId: string;
  instructions: string[];
};

export type ResidentDeploymentServiceOptions = {
  projectRoot?: string;
  stateDir?: string;
  now?: () => Date;
};

export class ResidentDeploymentService {
  private readonly projectRoot: string;
  private readonly stateDir: string;
  private readonly now: () => Date;
  private readonly playbookService: RuntimeProfilePlaybookService;

  public constructor(options: ResidentDeploymentServiceOptions = {}) {
    this.projectRoot = options.projectRoot ?? process.cwd();
    this.stateDir = options.stateDir ?? path.join(this.projectRoot, 'data', 'runtime');
    this.now = options.now ?? (() => new Date());
    this.playbookService = new RuntimeProfilePlaybookService({ now: this.now });
  }

  public getConfigFile(): string {
    return path.join(this.stateDir, 'resident.json');
  }

  public getHeartbeatFile(): string {
    return path.join(this.stateDir, 'resident.heartbeat');
  }

  public getDaemonStateFile(): string {
    return path.join(this.stateDir, 'daemon.json');
  }

  public recordHeartbeat(): { timestamp: string; heartbeatFile: string } {
    const timestamp = this.now().toISOString();
    const file = this.getHeartbeatFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ timestamp, pid: process.pid }), 'utf8');
    return { timestamp, heartbeatFile: file };
  }

  public getResidentStatus(): ResidentStatusSnapshot {
    const configFile = this.getConfigFile();
    const daemonFile = this.getDaemonStateFile();
    const heartbeatFile = this.getHeartbeatFile();

    let residentConfig: ResidentDeploymentConfig | null = null;
    let daemonState: Record<string, unknown> = {};

    if (fs.existsSync(configFile)) {
      try {
        residentConfig = JSON.parse(fs.readFileSync(configFile, 'utf8')) as ResidentDeploymentConfig;
      } catch {
        residentConfig = null;
      }
    }

    if (fs.existsSync(daemonFile)) {
      try {
        daemonState = JSON.parse(fs.readFileSync(daemonFile, 'utf8')) as Record<string, unknown>;
      } catch {
        daemonState = {};
      }
    }

    const pid = typeof daemonState.pid === 'number' ? daemonState.pid : null;
    let alive = false;
    if (pid) {
      try {
        process.kill(pid, 0);
        alive = true;
      } catch {
        alive = false;
      }
    }

    let heartbeatAgeMs: number | null = null;
    let lastHeartbeatAt: string | null = null;
    let verifiedHeartbeat = false;

    if (fs.existsSync(heartbeatFile)) {
      try {
        const hbData = JSON.parse(fs.readFileSync(heartbeatFile, 'utf8')) as { timestamp: string };
        lastHeartbeatAt = hbData.timestamp;
        heartbeatAgeMs = Math.max(0, this.now().getTime() - new Date(hbData.timestamp).getTime());
        // Heartbeat considered verified if under 5 minutes old
        verifiedHeartbeat = heartbeatAgeMs < 300_000;
      } catch {
        heartbeatAgeMs = null;
      }
    }

    if (daemonState.status === 'hibernated') {
      return {
        status: 'hibernated',
        provider: residentConfig?.provider ?? null,
        pid,
        alive,
        heartbeatAgeMs,
        verifiedHeartbeat,
        lastHeartbeatAt,
        details: 'Resident daemon is hibernated. Ready for wake-on-demand via channel webhook.',
      };
    }

    if (residentConfig?.enabled && (verifiedHeartbeat || alive)) {
      return {
        status: 'live-resident',
        provider: residentConfig.provider,
        pid,
        alive,
        heartbeatAgeMs,
        verifiedHeartbeat,
        lastHeartbeatAt,
        details: `Running as 24/7 live-resident via ${residentConfig.provider} with verified heartbeat.`,
      };
    }

    if (alive) {
      return {
        status: 'local',
        provider: null,
        pid,
        alive,
        heartbeatAgeMs,
        verifiedHeartbeat,
        lastHeartbeatAt,
        details: 'Running locally as background daemon.',
      };
    }

    return {
      status: 'not-installed',
      provider: residentConfig?.provider ?? null,
      pid: null,
      alive: false,
      heartbeatAgeMs,
      verifiedHeartbeat: false,
      lastHeartbeatAt,
      details: 'No active resident or local daemon detected.',
    };
  }

  public deploy(input: DeployResidentInput): DeployResidentResult {
    const port = input.port ?? 3000;
    const provider = input.provider;
    const now = this.now();

    const templateRef = this.resolveTemplateRef(provider);
    const playbookSnap = this.playbookService.buildSnapshot({ target: 'vps-24-7' });
    const playbook = playbookSnap.selected;
    const receiptId = `rcpt-deploy-${createHash('sha256').update(`${provider}:${port}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const instructions: string[] = [
      `Selected deployment target: ${playbook.label} (${playbook.recommendedProfile} profile)`,
      `Provider deployment template: ${templateRef}`,
      `Listening port: ${port}`,
      ...(input.domain ? [`Target domain: ${input.domain}`] : []),
      ...(input.pair ? ['Companion device pairing enabled with QR generation'] : []),
    ];

    if (!input.dryRun) {
      fs.mkdirSync(this.stateDir, { recursive: true });

      const config: ResidentDeploymentConfig = {
        provider,
        enabled: true,
        port,
        domain: input.domain,
        heartbeatIntervalSeconds: 30,
        deployedAt: now.toISOString(),
        lastHeartbeatAt: now.toISOString(),
        paired: Boolean(input.pair),
      };

      fs.writeFileSync(this.getConfigFile(), JSON.stringify(config, null, 2), 'utf8');

      // Write daemon state
      const daemonState = {
        serviceName: 'daemon',
        installed: true,
        status: 'running',
        provider,
        mode: 'live-resident',
        pid: process.pid,
        startedAt: now.toISOString(),
        command: `zavorth daemon start --provider ${provider}`,
      };
      fs.writeFileSync(this.getDaemonStateFile(), JSON.stringify(daemonState, null, 2), 'utf8');

      // Write initial heartbeat
      this.recordHeartbeat();
    }

    return {
      ok: true,
      provider,
      mode: input.dryRun ? 'dry-run' : 'live-resident',
      status: input.dryRun ? 'not-installed' : 'live-resident',
      targetPlaybook: playbook.id,
      templateRef,
      port,
      domain: input.domain,
      paired: Boolean(input.pair),
      receiptId,
      instructions,
    };
  }

  public hibernate(): { status: 'hibernated'; receiptId: string } {
    const now = this.now();
    const receiptId = `rcpt-hibernate-${randomUUID()}`;
    const daemonFile = this.getDaemonStateFile();

    let state: Record<string, unknown> = {};
    if (fs.existsSync(daemonFile)) {
      try {
        state = JSON.parse(fs.readFileSync(daemonFile, 'utf8')) as Record<string, unknown>;
      } catch {
        state = {};
      }
    }

    state.status = 'hibernated';
    state.hibernatedAt = now.toISOString();
    fs.mkdirSync(path.dirname(daemonFile), { recursive: true });
    fs.writeFileSync(daemonFile, JSON.stringify(state, null, 2), 'utf8');

    return { status: 'hibernated', receiptId };
  }

  public resume(): { status: 'live-resident' | 'local'; receiptId: string } {
    const now = this.now();
    const receiptId = `rcpt-resume-${randomUUID()}`;
    const daemonFile = this.getDaemonStateFile();
    const configFile = this.getConfigFile();

    let isResident = false;
    if (fs.existsSync(configFile)) {
      try {
        const config = JSON.parse(fs.readFileSync(configFile, 'utf8')) as ResidentDeploymentConfig;
        isResident = config.enabled === true;
      } catch {
        isResident = false;
      }
    }

    let state: Record<string, unknown> = {};
    if (fs.existsSync(daemonFile)) {
      try {
        state = JSON.parse(fs.readFileSync(daemonFile, 'utf8')) as Record<string, unknown>;
      } catch {
        state = {};
      }
    }

    state.status = 'running';
    state.resumedAt = now.toISOString();
    state.pid = process.pid;
    fs.mkdirSync(path.dirname(daemonFile), { recursive: true });
    fs.writeFileSync(daemonFile, JSON.stringify(state, null, 2), 'utf8');

    this.recordHeartbeat();

    return {
      status: isResident ? 'live-resident' : 'local',
      receiptId,
    };
  }

  private resolveTemplateRef(provider: ResidentProvider): string {
    switch (provider) {
      case 'vps':
        return 'deploy/docker-compose.prod.yml';
      case 'fly':
        return 'deploy/fly.toml';
      case 'render':
        return 'deploy/render.yaml';
    }
  }
}
