import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CapabilityIntakeService } from '../../../../src/domain/ecosystem/application/CapabilityIntakeService.js';
import { TrustVerifier } from '../../../../src/domain/ecosystem/trust/TrustVerifier.js';
import { TrustPolicyEvaluatorRegistry } from '../../../../src/domain/ecosystem/trust/TrustPolicyEvaluatorRegistry.js';
import { TrustedPublisherPolicyEvaluator } from '../../../../src/domain/ecosystem/trust/evaluators/TrustedPublisherPolicyEvaluator.js';
import { SourceResolutionPipeline } from '../../../../src/domain/ecosystem/source/SourceResolutionPipeline.js';
import type { SignatureVerifierPort } from '../../../../src/contracts/capability/source/SourceTransportContract.js';
import type { CapabilityIntakeCandidate, TrustPolicy } from '../../../../src/contracts/capability/CapabilityIntakePort.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('CapabilityIntakeService & TrustVerifier (Audited Architecture & E2E Pipeline)', () => {
  let root: string | undefined;

  beforeEach(() => {
    root = makeTempRoot('zavorth-audited-intake-');
  });

  afterEach(() => {
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  describe('TrustVerifier Strategy Pattern & Value Object', () => {
    const baseCandidate: CapabilityIntakeCandidate = {
      id: 'test-candidate-1',
      kind: 'skill',
      name: 'test-skill',
      title: 'Test Skill',
      description: 'A test capability candidate',
      relativeEntry: 'SKILL.md',
      trustState: 'quarantined',
      risk: 'low',
      reasons: [],
      tags: [],
      executableCodeDetected: false,
      instructionOnly: true,
      targetDirHint: 'skills/test-skill',
      metadata: {
        publisher: '@zavorth',
        signatureValid: true,
      },
    };

    it('denies candidate under strict policy with STRICT_POLICY_PREVIEW_ONLY code', () => {
      const policy: TrustPolicy = {
        kind: 'strict',
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(baseCandidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('STRICT_POLICY_PREVIEW_ONLY');
    });

    it('approves candidate with structured metadata publisher', () => {
      const candidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', signatureValid: true },
      };
      const policy: TrustPolicy = {
        kind: 'trusted-publisher',
        allowedPublishers: ['@anthropic', '@zavorth'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(true);
      expect(decision.code).toBe('APPROVED');
    });

    it('denies candidate with PUBLISHER_NOT_IN_ALLOWLIST when publisher is unknown', () => {
      const candidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@untrusted', signatureValid: true },
      };
      const policy: TrustPolicy = {
        kind: 'trusted-publisher',
        allowedPublishers: ['@anthropic', '@zavorth'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('PUBLISHER_NOT_IN_ALLOWLIST');
    });

    it('enforces requireSignature and verifies cryptographic signatures via port', () => {
      const mockVerifier: SignatureVerifierPort = {
        id: 'mock-verifier',
        verify: async (dir) => {
          if (dir?.includes('valid-sig')) {
            return { ok: true, status: 'verified', findings: [] };
          }
          return { ok: false, status: 'unsigned', findings: ['No signature'] };
        },
      };

      const registry = TrustPolicyEvaluatorRegistry.createDefault();
      registry.register(new TrustedPublisherPolicyEvaluator(mockVerifier));

      const candidateUnsigned: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', packageDir: '/path/unsigned', signatureValid: false },
      };

      const policy: TrustPolicy = {
        kind: 'trusted-publisher',
        allowedPublishers: ['@anthropic'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: true,
      };

      const decisionUnsigned = TrustVerifier.verify(candidateUnsigned, policy, 'path', registry);
      expect(decisionUnsigned.allowed).toBe(false);
      expect(decisionUnsigned.code).toBe('SIGNATURE_VERIFICATION_FAILED');

      const candidateSigned: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', packageDir: '/path/valid-sig', signatureValid: true },
      };

      const decisionSigned = TrustVerifier.verify(candidateSigned, policy, 'path', registry);
      expect(decisionSigned.allowed).toBe(true);
      expect(decisionSigned.code).toBe('APPROVED');
    });

    it('approves candidate under namespace-scoped policy with APPROVED code', () => {
      const candidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        id: 'mcp/github-explorer',
      };
      const policy: TrustPolicy = {
        kind: 'namespace-scoped',
        trustedNamespaces: ['mcp/', 'external/@zavorth/'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(true);
      expect(decision.code).toBe('APPROVED');
    });

    it('denies candidate with NAMESPACE_UNAUTHORIZED when namespace does not match', () => {
      const candidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        id: 'unauthorized/rogue-tool',
      };
      const policy: TrustPolicy = {
        kind: 'namespace-scoped',
        trustedNamespaces: ['mcp/'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('NAMESPACE_UNAUTHORIZED');
    });

    it('enforces offline-only policy rejecting remote transports with OFFLINE_TRANSPORT_FORBIDDEN', () => {
      const policy: TrustPolicy = {
        kind: 'offline-only',
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decisionRemote = TrustVerifier.verify(baseCandidate, policy, 'https-url');
      expect(decisionRemote.allowed).toBe(false);
      expect(decisionRemote.code).toBe('OFFLINE_TRANSPORT_FORBIDDEN');

      const decisionLocal = TrustVerifier.verify(baseCandidate, policy, 'path');
      expect(decisionLocal.allowed).toBe(true);
      expect(decisionLocal.code).toBe('APPROVED');
    });

    it('enforces risk ceiling with RISK_CEILING_EXCEEDED', () => {
      const highRiskCandidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        risk: 'critical',
      };
      const policy: TrustPolicy = {
        kind: 'offline-only',
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(highRiskCandidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('RISK_CEILING_EXCEEDED');
    });

    it('enforces executable code gating with EXECUTABLE_CODE_FORBIDDEN', () => {
      const executableCandidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        executableCodeDetected: true,
      };
      const policy: TrustPolicy = {
        kind: 'offline-only',
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = TrustVerifier.verify(executableCandidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('EXECUTABLE_CODE_FORBIDDEN');
    });
  });

  describe('CapabilityIntakeService End-to-End Pipeline Integration', () => {
    it('executes full pipeline: transport resolution -> provenance reading -> trust evaluation -> audit', async () => {
      if (!root) throw new Error('Root not initialized');

      // Create a local skill pack with package.json publisher provenance
      const skillDir = path.join(root, 'pack-provenance-e2e');
      fs.mkdirSync(skillDir, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir, 'package.json'),
        JSON.stringify({ name: 'e2e-skill', publisher: '@zavorth', version: '1.0.0' }),
        'utf8'
      );
      fs.writeFileSync(
        path.join(skillDir, 'SKILL.md'),
        '---\nname: e2e-skill\npublisher: @zavorth\n---\n\n# Provenance E2E Skill\n',
        'utf8'
      );

      let auditedRecord: { action: string; namespace: string } | null = null;
      const pipeline = SourceResolutionPipeline.createDefault();
      const service = new CapabilityIntakeService({
        projectRoot: root,
        pipeline,
        recordAudit: (entry) => {
          auditedRecord = { action: entry.action, namespace: entry.namespace };
        },
      });

      const result = await service.intake({
        source: skillDir,
        kind: 'skill',
        sourceKind: 'path',
        namespace: 'verified/e2e-pack',
        trustPolicy: {
          kind: 'trusted-publisher',
          allowedPublishers: ['@zavorth'],
          maxRiskLevel: 'medium',
          allowExecutable: false,
          requireSignature: false,
        },
        apply: false,
        allowExecutable: false,
        overwrite: false,
      });

      expect(result.ok).toBe(true);
      expect(result.status).toBe('preview-only');
      expect(auditedRecord).toEqual({ action: 'capability-intake', namespace: 'verified/e2e-pack' });
      expect(result.candidates.length).toBeGreaterThanOrEqual(1);

      // Verify that candidate was enriched with real metadata publisher from the pipeline
      const candidate = result.candidates[0];
      expect(candidate.metadata?.publisher).toBe('@zavorth');
      expect(candidate.trustState).toBe('quarantined');

      // UUID v4 format verification: 8-4-4-4-12 hex characters
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      for (const receipt of result.receipts) {
        if (receipt.id.startsWith('rcpt-trust-')) {
          const rawId = receipt.id.replace('rcpt-trust-', '');
          expect(uuidRegex.test(rawId)).toBe(true);
        }
      }
    });

    it('handles transport fetch failure cleanly with structured error receipt', async () => {
      if (!root) throw new Error('Root not initialized');

      const service = new CapabilityIntakeService({
        projectRoot: root,
        pipeline: SourceResolutionPipeline.createDefault({
          allowedHosts: ['internal.corp.net'], // Blocks any other host
        }),
      });

      const result = await service.intake({
        source: 'https://unauthorized-domain.com/pack.tar.gz',
        kind: 'skill',
        sourceKind: 'https-url',
        namespace: 'blocked/test',
        trustPolicy: {
          kind: 'offline-only',
          maxRiskLevel: 'medium',
          allowExecutable: false,
          requireSignature: false,
        },
        apply: false,
        allowExecutable: false,
        overwrite: false,
      });

      expect(result.ok).toBe(false);
      expect(result.status).toBe('denied');
      expect(result.receipts.length).toBe(1);
      expect(result.receipts[0]?.summary).toContain('Fetch failed');
      expect(result.issues[0]).toContain('[Fetch Error]');
    });
  });
});
