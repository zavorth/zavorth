/**
 * Two-Key Gate regression guard for sandbox isolation.
 *
 * Reaching local-jail needs two keys at once: the caller must declare
 * preferredLevel 'local-jail' (intent), and the runtime must hold either the
 * env capability or a per-call trust grant (authorisation). These tests pin
 * that contract so a future change cannot quietly turn 'auto' back into a
 * heuristic that downgrades isolation because no risk pattern matched.
 */
import { SandboxPolicyService } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService';

const LOCAL_JAIL_ENV = 'ZAVORTH_ALLOW_LOCAL_JAIL_SANDBOX';
const BENIGN_CODE = "logger.info('ok')";

describe('SandboxPolicyService two-key gate', () => {
  const originalEnv = process.env[LOCAL_JAIL_ENV];

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env[LOCAL_JAIL_ENV];
    } else {
      process.env[LOCAL_JAIL_ENV] = originalEnv;
    }
  });

  it('key 0: resolves dynamic code to container even when nothing looks risky', () => {
    delete process.env[LOCAL_JAIL_ENV];
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE);

    expect(resolved.securityLevel).toBe('container');
  });

  it('key 1 alone never downgrades isolation in auto mode', () => {
    process.env[LOCAL_JAIL_ENV] = 'true';
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE, 'auto', {
      allowTrustedLocalJail: true,
    });

    expect(resolved.securityLevel).toBe('container');
  });

  it('refuses local-jail when intent is declared but no capability is held', () => {
    delete process.env[LOCAL_JAIL_ENV];
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE, 'local-jail');

    expect(resolved.securityLevel).toBe('container');
  });

  it('grants local-jail when intent is declared and the env capability is held', () => {
    process.env[LOCAL_JAIL_ENV] = 'true';
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE, 'local-jail');

    expect(resolved.securityLevel).toBe('local-jail');
  });

  it('grants local-jail when intent is declared and the call carries the trust grant', () => {
    delete process.env[LOCAL_JAIL_ENV];
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE, 'local-jail', {
      allowTrustedLocalJail: true,
    });

    expect(resolved.securityLevel).toBe('local-jail');
  });

  it('keeps an explicit microvm request even when the caller also asks for local-jail', () => {
    process.env[LOCAL_JAIL_ENV] = 'true';
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('javascript', BENIGN_CODE, 'microvm');

    expect(resolved.securityLevel).toBe('microvm');
  });

  it('escalates recognised high-risk code to microvm regardless of the requested level', () => {
    delete process.env[LOCAL_JAIL_ENV];
    const policy = new SandboxPolicyService();

    const resolved = policy.resolveCodeExecutionPolicy('shell', 'sudo whoami', 'local-jail', {
      allowTrustedLocalJail: true,
    });

    expect(resolved.securityLevel).toBe('microvm');
  });
});