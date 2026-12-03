import { SandboxServeTool } from '../../../../src/domain/ecosystem/tools/SandboxServeTool.js';
import { SandboxProcessRuntime } from '../../../../src/domain/governance/infrastructure/sandbox/SandboxProcessRuntime.js';
import { SandboxPolicyService } from '../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService.js';
import { CanvasEgressGuardService } from '../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';

class MockChildProcess extends EventEmitter {
  public pid = 9999;
  public killed = false;

  public kill(signal?: NodeJS.Signals | number): boolean {
    this.killed = true;
    this.emit('exit', 0, signal);
    return true;
  }
}

describe('SandboxServeTool Suite (Wave 9 / P8 / G3)', () => {
  let runtime: SandboxProcessRuntime;
  let tool: SandboxServeTool;
  let mockProcess: MockChildProcess;

  beforeEach(() => {
    mockProcess = new MockChildProcess();
    runtime = new SandboxProcessRuntime({
      policyService: new SandboxPolicyService(),
      egressGuard: new CanvasEgressGuardService(),
      traceService: new GlassBoxTraceService(),
      spawnRunner: (() => mockProcess as unknown as ChildProcess) as never,
      // The mock process never binds a socket; readiness is stubbed while the
      // real default probe stays a fail-closed TCP connection in production.
      probeServerReady: async () => true,
    });
    tool = new SandboxServeTool({ runtime });
  });

  afterEach(async () => {
    await runtime.teardownAll();
  });

  it('exposes standard tool metadata', () => {
    expect(tool.name).toBe('zavorth_sandbox_serve');
    expect(tool.description).toContain('sandboxed application servers');
    expect(tool.parameters.required).toContain('action');
  });

  it('starts a sandboxed process when given valid parameters and explicit approval', async () => {
    const rawResult = await tool.execute({
      action: 'start',
      session_id: 'sess-tool-alpha',
      command: 'npm run dev',
      port: 49400,
      user_approved: true,
      ttl_minutes: 15,
    });

    const parsed = JSON.parse(rawResult);
    expect(parsed.ok).toBe(true);
    expect(parsed.action).toBe('start');
    expect(parsed.process.sessionId).toBe('sess-tool-alpha');
    expect(parsed.process.port).toBe(49400);
    expect(parsed.process.host).toBe('127.0.0.1');
    expect(parsed.process.status).toBe('running');
  });

  it('rejects start when explicit user approval is missing', async () => {
    const rawResult = await tool.execute({
      action: 'start',
      session_id: 'sess-tool-deny',
      command: 'npm run dev',
      port: 49410,
      user_approved: false,
    });

    const parsed = JSON.parse(rawResult);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('Explicit user approval is required');
  });

  it('queries server status and lists active servers', async () => {
    await tool.execute({
      action: 'start',
      session_id: 'sess-tool-query',
      command: 'node app.js',
      port: 49420,
      user_approved: true,
    });

    const statusRaw = await tool.execute({
      action: 'status',
      session_id: 'sess-tool-query',
    });
    const statusParsed = JSON.parse(statusRaw);
    expect(statusParsed.ok).toBe(true);
    expect(statusParsed.found).toBe(true);
    expect(statusParsed.process.sessionId).toBe('sess-tool-query');

    const listRaw = await tool.execute({ action: 'list' });
    const listParsed = JSON.parse(listRaw);
    expect(listParsed.ok).toBe(true);
    expect(listParsed.count).toBe(1);
    expect(listParsed.servers[0].sessionId).toBe('sess-tool-query');
  });

  it('stops a running server upon request', async () => {
    await tool.execute({
      action: 'start',
      session_id: 'sess-tool-stop',
      command: 'node app.js',
      port: 49430,
      user_approved: true,
    });

    const stopRaw = await tool.execute({
      action: 'stop',
      session_id: 'sess-tool-stop',
    });
    const stopParsed = JSON.parse(stopRaw);
    expect(stopParsed.ok).toBe(true);
    expect(stopParsed.stopped).toBe(true);

    const checkRaw = await tool.execute({
      action: 'status',
      session_id: 'sess-tool-stop',
    });
    const checkParsed = JSON.parse(checkRaw);
    expect(checkParsed.found).toBe(false);
  });

  it('rejects start when approvalValidator denies launch even if user_approved is true', async () => {
    const gatedTool = new SandboxServeTool({
      runtime,
      approvalValidator: async () => false,
    });

    const rawResult = await gatedTool.execute({
      action: 'start',
      session_id: 'sess-tool-gate-deny',
      command: 'npm run dev',
      port: 49450,
      user_approved: true,
    });

    const parsed = JSON.parse(rawResult);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('Explicit user approval verification failed');
  });

  it('allows start when approvalValidator confirms operator verification', async () => {
    let validatorCalled = false;
    const verifiedTool = new SandboxServeTool({
      runtime,
      approvalValidator: async (ctx) => {
        validatorCalled = true;
        expect(ctx.sessionId).toBe('sess-tool-gate-allow');
        expect(ctx.port).toBe(49460);
        return true;
      },
    });

    const rawResult = await verifiedTool.execute({
      action: 'start',
      session_id: 'sess-tool-gate-allow',
      command: 'npm run dev',
      port: 49460,
      user_approved: true,
    });

    const parsed = JSON.parse(rawResult);
    expect(parsed.ok).toBe(true);
    expect(validatorCalled).toBe(true);
    expect(parsed.process.sessionId).toBe('sess-tool-gate-allow');
  });
});
