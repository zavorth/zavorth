import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CapabilityIntakeService } from '../../../../src/domain/ecosystem/application/CapabilityIntakeService.js';
import { TrustVerifier } from '../../../../src/domain/ecosystem/trust/TrustVerifier.js';
import { TrustPolicyEvaluatorRegistry } from '../../../../src/domain/ecosystem/trust/TrustPolicyEvaluatorRegistry.js';
import { TrustedPublisherPolicyEvaluator } from '../../../../src/domain/ecosystem/trust/evaluators/TrustedPublisherPolicyEvaluator.js';
import { SourceResolutionPipeline } from '../../../../src/domain/ecosystem/source/SourceResolutionPipeline.js';
import { PluginSignatureService } from '../../../../src/domain/ecosystem/application/PluginSignatureService.js';
import type { SignatureVerifierPort } from '../../../../src/contracts/capability/source/SourceTransportContract.js';
import type { CapabilityIntakeCandidate, TrustPolicy } from '../../../../src/contracts/capability/CapabilityIntakePort.js';

describe('CapabilityIntakeService & TrustVerifier (Audited Architecture & E2E Pipeline)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'capability-intake-test-'));
  });

  afterEach(() => {
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  const baseCandidate: CapabilityIntakeCandidate = {
    id: 'skill:test-candidate:0',
    kind: 'skill',
    name: 'test-candidate',
    title: 'skill · test-candidate',
    description: 'Discovered test candidate',
    relativeEntry: 'SKILL.md',
    trustState: 'quarantined',
    risk: 'low',
    reasons: ['skill-marker'],
    tags: ['skill', 'path', 'low'],
    executableCodeDetected: false,
    instructionOnly: true,
    targetDirHint: '/path/hint',
  };

  describe('TrustVerifier Strategy Pattern & Verification', () => {
    it('denies candidate under strict policy with STRICT_POLICY_PREVIEW_ONLY code', async () => {
      const policy: TrustPolicy = {
        kind: 'strict',
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decision = await TrustVerifier.verify(baseCandidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('STRICT_POLICY_PREVIEW_ONLY');
    });

    it('approves candidate with structured metadata publisher', async () => {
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

      const decision = await TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(true);
      expect(decision.code).toBe('APPROVED');
      expect(decision.signatureStatus).toBe('not_required');
    });

    it('denies candidate with PUBLISHER_NOT_IN_ALLOWLIST when publisher is unknown', async () => {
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

      const decision = await TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('PUBLISHER_NOT_IN_ALLOWLIST');
    });

    it('enforces requireSignature and verifies cryptographic signatures via port', async () => {
      const mockVerifier: SignatureVerifierPort = {
        id: 'mock-verifier',
        verify: async (packageDir, options) => {
          if (packageDir?.includes('valid-sig')) {
            return { ok: true, status: 'verified', findings: [] };
          }
          return { ok: false, status: 'unsigned', findings: ['No signature found'] };
        },
      };

      const registry = TrustPolicyEvaluatorRegistry.createDefault();
      registry.register(new TrustedPublisherPolicyEvaluator(mockVerifier));

      const candidateUnsigned: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', packageDir: '/path/unsigned' },
      };

      const policy: TrustPolicy = {
        kind: 'trusted-publisher',
        allowedPublishers: ['@anthropic'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: true,
      };

      const decisionUnsigned = await TrustVerifier.verify(candidateUnsigned, policy, 'path', registry);
      expect(decisionUnsigned.allowed).toBe(false);
      expect(decisionUnsigned.code).toBe('SIGNATURE_VERIFICATION_FAILED');
      expect(decisionUnsigned.signatureStatus).toBe('unsigned');

      const candidateSigned: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', packageDir: '/path/valid-sig' },
      };

      const decisionSigned = await TrustVerifier.verify(candidateSigned, policy, 'path', registry);
      expect(decisionSigned.allowed).toBe(true);
      expect(decisionSigned.code).toBe('APPROVED');
      expect(decisionSigned.signatureStatus).toBe('verified');
    });

    it('rejects candidate with pre-set signatureValid: true when real verifier fails (no shortcut bypass)', async () => {
      const failingVerifier: SignatureVerifierPort = {
        id: 'failing-verifier',
        verify: async () => ({ ok: false, status: 'mismatch', findings: ['Tampered checksum'] }),
      };

      const registry = TrustPolicyEvaluatorRegistry.createDefault();
      registry.register(new TrustedPublisherPolicyEvaluator(failingVerifier));

      // Attacker tries to bypass by injecting signatureValid: true
      const forgedCandidate: CapabilityIntakeCandidate = {
        ...baseCandidate,
        metadata: { publisher: '@anthropic', packageDir: '/path/tampered', signatureValid: true },
      };

      const policy: TrustPolicy = {
        kind: 'trusted-publisher',
        allowedPublishers: ['@anthropic'],
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: true,
      };

      const decision = await TrustVerifier.verify(forgedCandidate, policy, 'path', registry);
      // Real verifier was invoked; attacker shortcut fails!
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('SIGNATURE_VERIFICATION_FAILED');
      expect(decision.signatureStatus).toBe('failed');
    });

    it('approves candidate under namespace-scoped policy with APPROVED code', async () => {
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

      const decision = await TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(true);
      expect(decision.code).toBe('APPROVED');
    });

    it('denies candidate with NAMESPACE_UNAUTHORIZED when namespace does not match', async () => {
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

      const decision = await TrustVerifier.verify(candidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('NAMESPACE_UNAUTHORIZED');
    });

    it('enforces offline-only policy rejecting remote transports with OFFLINE_TRANSPORT_FORBIDDEN', async () => {
      const policy: TrustPolicy = {
        kind: 'offline-only',
        maxRiskLevel: 'medium',
        allowExecutable: false,
        requireSignature: false,
      };

      const decisionRemote = await TrustVerifier.verify(baseCandidate, policy, 'https-url');
      expect(decisionRemote.allowed).toBe(false);
      expect(decisionRemote.code).toBe('OFFLINE_TRANSPORT_FORBIDDEN');

      const decisionLocal = await TrustVerifier.verify(baseCandidate, policy, 'path');
      expect(decisionLocal.allowed).toBe(true);
      expect(decisionLocal.code).toBe('APPROVED');
    });

    it('enforces risk ceiling with RISK_CEILING_EXCEEDED', async () => {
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

      const decision = await TrustVerifier.verify(highRiskCandidate, policy, 'path');
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe('RISK_CEILING_EXCEEDED');
    });

    it('enforces executable code gating with EXECUTABLE_CODE_FORBIDDEN', async () => {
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

      const decision = await TrustVerifier.verify(executableCandidate, policy, 'path');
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
      expect(candidate.metadata?.signatureStatus).toBe('not_required');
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

    it('verifies real cryptographic signature end-to-end on signed skill pack', async () => {
      if (!root) throw new Error('Root not initialized');

      // 1. Create a signed skill package
      const signedSkillDir = path.join(root, 'pack-signed-crypto');
      fs.mkdirSync(signedSkillDir, { recursive: true });
      fs.writeFileSync(
        path.join(signedSkillDir, 'package.json'),
        JSON.stringify({ name: 'crypto-signed-skill', publisher: '@zavorth', version: '2.0.0' }),
        'utf8'
      );
      fs.writeFileSync(
        path.join(signedSkillDir, 'SKILL.md'),
        '---\nname: crypto-signed-skill\npublisher: @zavorth\n---\n\n# Crypto Signed Skill Content\n',
        'utf8'
      );

      // Sign the package using PluginSignatureService creating a real SIGNATURE sidecar
      const sigService = new PluginSignatureService();
      const signResult = sigService.signPackage(signedSkillDir);
      expect(signResult.ok).toBe(true);
      expect(fs.existsSync(path.join(signedSkillDir, 'SIGNATURE'))).toBe(true);

      const service = new CapabilityIntakeService({
        projectRoot: root,
        pipeline: SourceResolutionPipeline.createDefault(),
      });

      // 2. Intake with requireSignature: true -> must succeed because real signature is present and valid
      const result = await service.intake({
        source: signedSkillDir,
        kind: 'skill',
        sourceKind: 'path',
        namespace: 'crypto/signed-pack',
        trustPolicy: {
          kind: 'trusted-publisher',
          allowedPublishers: ['@zavorth'],
          maxRiskLevel: 'medium',
          allowExecutable: false,
          requireSignature: true,
        },
        apply: false,
        allowExecutable: false,
        overwrite: false,
      });

      expect(result.ok).toBe(true);
      expect(result.status).toBe('preview-only');
      expect(result.candidates.length).toBeGreaterThanOrEqual(1);
      const candidate = result.candidates[0];
      expect(candidate.metadata?.publisher).toBe('@zavorth');
      expect(candidate.metadata?.signatureStatus).toBe('verified');
      expect(candidate.metadata?.signatureValid).toBe(true);
      expect(candidate.metadata?.hasSignatureArtifacts).toBe(true);
    });

    it('denies unsigned skill pack when requireSignature: true is requested', async () => {
      if (!root) throw new Error('Root not initialized');

      const unsignedDir = path.join(root, 'pack-unsigned-strict');
      fs.mkdirSync(unsignedDir, { recursive: true });
      fs.writeFileSync(
        path.join(unsignedDir, 'package.json'),
        JSON.stringify({ name: 'unsigned-skill', publisher: '@zavorth', version: '1.0.0' }),
        'utf8'
      );
      fs.writeFileSync(
        path.join(unsignedDir, 'SKILL.md'),
        '---\nname: unsigned-skill\npublisher: @zavorth\n---\n\n# Unsigned Skill\n',
        'utf8'
      );

      const service = new CapabilityIntakeService({
        projectRoot: root,
        pipeline: SourceResolutionPipeline.createDefault(),
      });

      const result = await service.intake({
        source: unsignedDir,
        kind: 'skill',
        sourceKind: 'path',
        namespace: 'crypto/unsigned-pack',
        trustPolicy: {
          kind: 'trusted-publisher',
          allowedPublishers: ['@zavorth'],
          maxRiskLevel: 'medium',
          allowExecutable: false,
          requireSignature: true,
        },
        apply: false,
        allowExecutable: false,
        overwrite: false,
      });

      expect(result.ok).toBe(false);
      expect(result.status).toBe('denied');
      const candidate = result.candidates[0];
      expect(candidate.trustState).toBe('denied');
      expect(candidate.metadata?.signatureStatus).toBe('unsigned');
      expect(candidate.metadata?.signatureValid).toBe(false);
      expect(result.issues[0]).toContain('SIGNATURE_VERIFICATION_FAILED');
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
