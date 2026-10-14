import { ZavorthSandboxActionService } from "../../src/domain/ecosystem/infrastructure/sandbox/ZavorthSandboxActionService.js";
import { SandboxExecutionService } from "../../src/domain/ecosystem/infrastructure/sandbox/SandboxExecutionService.js";

describe('Canvas governed sandbox execution', () => {
  it('previews and executes approved JavaScript when a sandbox profile is available', async () => {
    const action = new ZavorthSandboxActionService();
    const preview = await action.preview({
      code: 'console.log("canvas-sandbox-ok")',
      language: 'javascript',
      mode: 'dry-run',
      requestedBy: 'phase6-e2e',
      sourceSurface: 'phase6-e2e',
    });

    expect(preview.envelope || preview.mutationPlan || preview.status).toBeTruthy();
    if (preview.status !== 'ready' || !preview.envelope) {
      expect(['blocked', 'waiting_approval']).toContain(preview.status);
      return;
    }

    const report = await new SandboxExecutionService().executeEnvelope(preview.envelope, {
      code: 'console.log("canvas-sandbox-ok")',
      language: 'javascript',
    });
    expect(report.status).toBe('completed');
    expect(report.stdout).toContain('canvas-sandbox-ok');
    expect(report.auditId).toBeTruthy();
  }, 120000);
});
