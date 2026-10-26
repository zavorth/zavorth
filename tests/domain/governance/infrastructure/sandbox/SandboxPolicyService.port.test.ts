import { SandboxPolicyService } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService.js';

describe('SandboxPolicyService: Port Allowlist & Serve Safety Policy Suite (P8/G3)', () => {
  let policyService: SandboxPolicyService;

  beforeEach(() => {
    policyService = new SandboxPolicyService();
  });

  describe('isPortAllowed', () => {
    it('allows safe unprivileged ports in the range 1025-65535', () => {
      expect(policyService.isPortAllowed(3000)).toBe(true);
      expect(policyService.isPortAllowed(5173)).toBe(true);
      expect(policyService.isPortAllowed(8081)).toBe(true);
      expect(policyService.isPortAllowed(49200)).toBe(true);
      expect(policyService.isPortAllowed(65535)).toBe(true);
      expect(policyService.isPortAllowed(1025)).toBe(true);
    });

    it('rejects privileged ports <= 1024', () => {
      expect(policyService.isPortAllowed(80)).toBe(false);
      expect(policyService.isPortAllowed(443)).toBe(false);
      expect(policyService.isPortAllowed(22)).toBe(false);
      expect(policyService.isPortAllowed(1024)).toBe(false);
      expect(policyService.isPortAllowed(0)).toBe(false);
      expect(policyService.isPortAllowed(-1)).toBe(false);
    });

    it('rejects ports exceeding 65535 or non-integers', () => {
      expect(policyService.isPortAllowed(65536)).toBe(false);
      expect(policyService.isPortAllowed(70000)).toBe(false);
      expect(policyService.isPortAllowed(3000.5)).toBe(false);
      expect(policyService.isPortAllowed(NaN)).toBe(false);
    });

    it('blocks critical database and infrastructure ports', () => {
      expect(policyService.isPortAllowed(3306)).toBe(false); // MySQL
      expect(policyService.isPortAllowed(5432)).toBe(false); // PostgreSQL
      expect(policyService.isPortAllowed(6379)).toBe(false); // Redis
      expect(policyService.isPortAllowed(27017)).toBe(false); // MongoDB
      expect(policyService.isPortAllowed(2375)).toBe(false); // Docker unencrypted
      expect(policyService.isPortAllowed(2376)).toBe(false); // Docker TLS
      expect(policyService.isPortAllowed(8080)).toBe(false); // Common proxy/web
      expect(policyService.isPortAllowed(5000)).toBe(false); // Registry / sensitive
    });
  });

  describe('validateServePolicy', () => {
    it('approves compliant requests bound strictly to 127.0.0.1 with user approval', () => {
      const result = policyService.validateServePolicy({
        port: 5173,
        host: '127.0.0.1',
        userApproved: true,
        command: 'npm run dev',
      });

      expect(result.allowed).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it('rejects requests bound to 0.0.0.0 or external interfaces', () => {
      const resultWildcard = policyService.validateServePolicy({
        port: 5173,
        host: '0.0.0.0',
        userApproved: true,
        command: 'npm run dev',
      });

      expect(resultWildcard.allowed).toBe(false);
      expect(resultWildcard.reason).toContain('Publish host must be bound to 127.0.0.1 only');

      const resultExternal = policyService.validateServePolicy({
        port: 5173,
        host: '192.168.1.10',
        userApproved: true,
        command: 'npm run dev',
      });

      expect(resultExternal.allowed).toBe(false);
      expect(resultExternal.reason).toContain('Publish host must be bound to 127.0.0.1 only');
    });

    it('rejects requests lacking explicit user approval', () => {
      const resultUnapproved = policyService.validateServePolicy({
        port: 3000,
        host: '127.0.0.1',
        userApproved: false,
        command: 'node server.js',
      });

      expect(resultUnapproved.allowed).toBe(false);
      expect(resultUnapproved.reason).toContain('Explicit user approval is required');

      const resultMissing = policyService.validateServePolicy({
        port: 3000,
        host: '127.0.0.1',
        command: 'node server.js',
      });

      expect(resultMissing.allowed).toBe(false);
      expect(resultMissing.reason).toContain('Explicit user approval is required');
    });

    it('rejects disallowed or blocked ports', () => {
      const result = policyService.validateServePolicy({
        port: 5432,
        host: '127.0.0.1',
        userApproved: true,
        command: 'npm run dev',
      });

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('outside the allowed non-privileged unreserved port range');
    });

    it('rejects high-risk exploit commands', () => {
      const result = policyService.validateServePolicy({
        port: 3000,
        host: '127.0.0.1',
        userApproved: true,
        command: 'sudo rm -rf / && node index.js',
      });

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('critical high-risk execution patterns');
    });
  });
});
