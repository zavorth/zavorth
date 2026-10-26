import { executeSupervisedProcess } from '../../adapters/supervisor/SupervisedProcessExecution.js';
import { createAppScriptExecutionId, digestAppScriptRequest, type AppScriptAdapter, type AppScriptRequest, type AppScriptResult } from './AppScriptAdapter.js';
import { AppScriptAdapterRegistry, type PersistedAppScriptAdapter } from './AppScriptAdapterRegistry.js';
import { decideRiskPolicy, type RiskPolicyPostureSource } from '../../domain/security/RiskPolicyEngine.js';
import fs from 'node:fs';
import path from 'node:path';

type CommandAdapterOptions = {
  executable: string;
  targetKinds?: readonly ('application' | 'website' | 'cli' | 'unknown')[];
  language?: string;
};

export class AppScriptExecutionService {
  private readonly projectRoot: string;

  public readonly registry: AppScriptAdapterRegistry;

  public constructor(
    registry?: AppScriptAdapterRegistry,
    options: { projectRoot?: string; postureSource?: RiskPolicyPostureSource } = {},
  ) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.postureSource = options.postureSource;
    this.registry = registry || new AppScriptAdapterRegistry(options);
    this.registry.loadPersistedCommandAdapters((entry) => this.createCommandAdapter(entry));
  }

  private readonly postureSource: RiskPolicyPostureSource | undefined;

  public async run(request: AppScriptRequest): Promise<AppScriptResult> {
    const adapter = this.registry.get(request.adapterId);
    if (!adapter) return this.result(request, 'blocked', `Unknown app script adapter: ${request.adapterId}.`);
    if (!adapter.canHandle(request)) return this.result(request, 'blocked', `Adapter ${adapter.id} does not handle this target.`);
    const preview = await adapter.preview(request);
    if (request.dryRun !== false) return preview;
    if (!request.approved) return this.result(request, 'approval_required', 'Live app script execution requires explicit operator approval.');
    if (!adapter.liveExecutionAllowed) return this.result(request, 'blocked', `Adapter ${adapter.id} does not allow live execution.`);
    const policy = decideRiskPolicy({
      category: request.riskCategory || 'app-script-execution',
      domain: 'desktop',
      matchedRisks: ['app-script.execute'],
      reason: 'App script execution is a live mutation governed by the unified risk policy.',
      mutationRequested: true,
      origin: 'operator',
      postureSource: this.postureSource,
    });
    if (policy.action === 'deny') return this.result(request, 'blocked', policy.reason);
    if (policy.action === 'require_owner_approval' && !request.approvalId) {
      return this.result(request, 'approval_required', policy.reason);
    }
    if (!request.approvalId || !request.authorizationDigest) {
      return this.result(request, 'approval_required', 'Live app script execution requires a scoped approval id and payload digest.');
    }
    if (request.authorizationDigest !== digestAppScriptRequest(request)) {
      return this.result(request, 'blocked', 'The approval digest does not match the exact app script payload.');
    }
    const result = await adapter.execute(request);
    this.persistReceipt(result);
    return result;
  }

  public registerCommandAdapter(options: CommandAdapterOptions): AppScriptAdapter {
    const adapter = this.createCommandAdapter({
      id: `command:${options.executable}`,
      label: `Command app script (${options.executable})`,
      targetKinds: options.targetKinds || ['application', 'cli', 'unknown'],
      languages: [options.language || 'shell'],
      liveExecutionAllowed: true,
      kind: 'command',
      executable: options.executable,
    });
    this.registry.register(adapter);
    return adapter;
  }

  /**
   * Register an existing browser capability without duplicating Playwright.
   * The script is a JSON action payload understood by the supplied tool; the
   * tool remains responsible for DOM policy, profile access and browser state.
   */
  public registerBrowserAdapter(tool: {
    execute: (args: Record<string, unknown>, context?: Record<string, unknown>) => Promise<{ success: boolean; error?: string; output?: unknown }>;
  }): AppScriptAdapter {
    const adapter: AppScriptAdapter = {
      id: 'browser:existing-playwright',
      label: 'Existing browser capability adapter',
      targetKinds: ['website', 'application'],
      languages: ['json-playwright-action'],
      liveExecutionAllowed: true,
      canHandle: (request) => request.adapterId === 'browser:existing-playwright',
      preview: async (request) => this.result(request, 'preview', 'Browser action payload validated; no browser action ran.'),
      execute: async (request) => {
        let args: Record<string, unknown>;
        try {
          args = JSON.parse(request.script) as Record<string, unknown>;
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          return this.result(request, 'failed', `Browser adapter requires a JSON Playwright action payload: ${message}`);
        }
        const output = await tool.execute(args, {
          sessionId: request.target || 'app-script-browser',
          approvalId: request.approved ? `app-script:${request.target || 'approved'}` : undefined,
        });
        return this.result(request, output.success ? 'executed' : 'failed', output.error || 'Browser capability executed.', typeof output.output === 'string' ? output.output : JSON.stringify(output.output || ''));
      },
    };
    if (!this.registry.get(adapter.id)) this.registry.register(adapter);
    return adapter;
  }

  private createCommandAdapter(options: PersistedAppScriptAdapter): AppScriptAdapter {
    const adapter: AppScriptAdapter = {
      id: `command:${options.executable}`,
      label: `Command app script (${options.executable})`,
      targetKinds: options.targetKinds,
      languages: options.languages,
      liveExecutionAllowed: true,
      canHandle: (request) => request.adapterId === `command:${options.executable}`,
      preview: async (request) => this.commandResult(request, 'preview', null),
      execute: async (request) => {
        const execution = await executeSupervisedProcess({
          executable: options.executable,
          args: [request.script, ...(request.args || [])],
          cwd: request.cwd || process.cwd(),
          timeoutMs: request.timeoutMs || 60_000,
        });
        return this.commandResult(request, execution.ok ? 'executed' : 'failed', execution);
      },
    };
    return adapter;
  }

  private commandResult(request: AppScriptRequest, status: AppScriptResult['status'], execution: { stdout?: string; stderr?: string; errorMessage?: string | null } | null): AppScriptResult {
    return this.result(request, status, execution?.errorMessage || (status === 'preview' ? 'Preview only; no process was started.' : 'Command execution completed.'), execution?.stdout || '', execution?.stderr || '');
  }

  private result(request: AppScriptRequest, status: AppScriptResult['status'], summary: string, stdout = '', stderr = ''): AppScriptResult {
    const result: AppScriptResult = {
      ok: status === 'preview' || status === 'executed',
      status,
      adapterId: request.adapterId,
      executionId: createAppScriptExecutionId(),
      summary,
      stdout,
      stderr,
      receipt: {
        id: `receipt-${createAppScriptExecutionId()}`,
        createdAt: new Date().toISOString(),
        target: request.target || null,
        sourceSurface: request.sourceSurface || null,
        actorId: request.actorId || null,
        approved: request.approved === true,
        liveExecution: status === 'executed',
        authorizationDigest: request.authorizationDigest || digestAppScriptRequest(request),
      },
    };
    if (status === 'preview' || status === 'approval_required' || status === 'blocked') {
      this.persistReceipt(result);
    }
    return result;
  }

  private persistReceipt(result: AppScriptResult): void {
    const receiptPath = path.join(this.projectRoot, '.zavorth', 'receipts', 'app-script.json');
    try {
      const directory = path.dirname(receiptPath);
      fs.mkdirSync(directory, { recursive: true });
      let entries: AppScriptResult['receipt'][] = [];
      if (fs.existsSync(receiptPath)) {
        const parsed = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as unknown;
        if (Array.isArray(parsed)) entries = parsed as AppScriptResult['receipt'][];
      }
      entries.push(result.receipt);
      const temporaryPath = `${receiptPath}.${process.pid}.tmp`;
      fs.writeFileSync(temporaryPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
      fs.renameSync(temporaryPath, receiptPath);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to persist app-script receipt: ${message}`, { cause: error });
    }
  }

}
