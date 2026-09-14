import fs from 'fs';
import os from 'os';
import path from 'path';
import { confirmDiscoveryProposal } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js';
import {
  adjudicateCandidates,
  consumeProposalForConfirm,
  createDiscoveryProposal,
  detectProposalDrift,
  finalizeProposalConsumption,
  getDiscoveryProposal,
  resolveProposalSelection,
  revokeDiscoveryProposal,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryProposal.js';
import type { RankedCliCandidate } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryOrchestrator.js';

const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p3-registry-'));
process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryOverrideDir, 'cli-tools.json');

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

function candidate(candidatePath: string, score: number, sourceId = 'path'): RankedCliCandidate {
  return {
    candidatePath,
    realpath: candidatePath,
    observedName: path.basename(candidatePath),
    score,
    evidences: [{ sourceId, candidatePath, observedName: path.basename(candidatePath), matchKind: 'exact', hint: null }],
  };
}

describe('P3 deterministic adjudication', () => {
  it('declares single-clear with a dominant top candidate', () => {
    const verdict = adjudicateCandidates(
      [candidate('C:/a.exe', 0.95), candidate('C:/b.exe', 0.5)],
      true,
    );
    expect(verdict.verdict).toBe('single-clear');
    expect(verdict.recommendedIndex).toBe(0);
  });

  it('declares ambiguous when the top candidates are within the margin', () => {
    const verdict = adjudicateCandidates(
      [candidate('C:/a.exe', 0.9), candidate('C:/b.exe', 0.85)],
      true,
    );
    expect(verdict.verdict).toBe('ambiguous');
    expect(verdict.recommendedIndex).toBeNull();
  });

  it('declares none when there are no candidates', () => {
    expect(adjudicateCandidates([], null).verdict).toBe('none');
  });

  it('declares unverified when the clear winner is not runnable', () => {
    const verdict = adjudicateCandidates([candidate('C:/a.exe', 0.95)], false);
    expect(verdict.verdict).toBe('unverified');
    expect(verdict.recommendedIndex).toBe(0);
  });

  it('honors threshold overrides from the environment', () => {
    process.env.ZAVORTH_DISCOVERY_CLEAR_THRESHOLD = '0.99';
    try {
      expect(adjudicateCandidates([candidate('C:/a.exe', 0.95)], true).verdict).toBe('ambiguous');
    } finally {
      delete process.env.ZAVORTH_DISCOVERY_CLEAR_THRESHOLD;
    }
  });
});

describe('P3 proposal lifecycle', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p3-prop-'));
  const first = path.join(dir, 'alpha.cmd');
  const second = path.join(dir, 'beta.cmd');
  fs.writeFileSync(first, '@echo off\r\necho alpha\r\n', 'utf8');
  fs.writeFileSync(second, '@echo off\r\necho beta\r\n', 'utf8');

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function makeProposal() {
    return createDiscoveryProposal({
      toolId: 'p3-tool',
      variants: ['p3-tool'],
      candidates: [candidate(first, 0.95), candidate(second, 0.6)],
      sourcesQueried: ['path'],
      bestRunnable: true,
    });
  }

  it('creates a pending proposal with verdict and snapshots', () => {
    const proposal = makeProposal();
    expect(proposal.proposalId).toMatch(/^prop_[0-9a-f]+$/);
    expect(proposal.status).toBe('pending');
    expect(proposal.verdict).toBe('single-clear');
    expect(proposal.candidates).toHaveLength(2);
    expect(proposal.candidates[0].sizeBytes).toBeGreaterThan(0);
    expect(getDiscoveryProposal(proposal.proposalId)?.proposalId).toBe(proposal.proposalId);
  });

  it('resolves selections by index and by path', () => {
    const proposal = makeProposal();
    expect(resolveProposalSelection(proposal, { index: 1 })?.commandPath).toBe(second);
    expect(resolveProposalSelection(proposal, { commandPath: ` ${second.toUpperCase()} ` })?.commandPath).toBe(second);
    expect(resolveProposalSelection(proposal, { index: 9 })).toBeNull();
    expect(resolveProposalSelection(proposal, { commandPath: 'C:/nope.exe' })).toBeNull();
  });

  it('confirms through the proposal and consumes it exactly once', async () => {
    const proposal = makeProposal();
    const first = await confirmDiscoveryProposal(proposal.proposalId, { index: 0 }, { timeoutMs: 15000 });
    expect(first.ok).toBe(true);
    expect(first.proposalId).toBe(proposal.proposalId);
    expect(first.evidenceChanged).toBe(false);
    expect(first.registration?.toolId).toBe('p3-tool');
    const reuse = await confirmDiscoveryProposal(proposal.proposalId, { index: 0 }, { timeoutMs: 15000 });
    expect(reuse.ok).toBe(false);
    expect(reuse.reason).toBe('proposal-invalid');
  });

  it('detects bytes changed between proposal and confirmation', async () => {
    const proposal = makeProposal();
    fs.appendFileSync(first, 'REM drifted\r\n');
    try {
      const result = await confirmDiscoveryProposal(proposal.proposalId, { index: 0 }, { timeoutMs: 15000 });
      expect(result.ok).toBe(true);
      expect(result.evidenceChanged).toBe(true);
    } finally {
      fs.writeFileSync(first, '@echo off\r\necho alpha\r\n', 'utf8');
    }
  });

  it('rejects expired proposals', async () => {
    const proposal = createDiscoveryProposal(
      {
        toolId: 'p3-expired',
        variants: ['p3-expired'],
        candidates: [candidate(first, 0.95)],
        sourcesQueried: ['path'],
        bestRunnable: true,
      },
      { ttlMs: -1 },
    );
    expect(getDiscoveryProposal(proposal.proposalId)).toBeNull();
    const result = await confirmDiscoveryProposal(proposal.proposalId, { index: 0 });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('proposal-invalid');
  });

  it('revokes pending proposals', async () => {
    const proposal = makeProposal();
    expect(revokeDiscoveryProposal(proposal.proposalId)).toBe(true);
    expect(revokeDiscoveryProposal(proposal.proposalId)).toBe(false);
    const result = await confirmDiscoveryProposal(proposal.proposalId, { index: 0 });
    expect(result.ok).toBe(false);
  });

  it('detects drift directly from a snapshot', () => {
    const proposal = makeProposal();
    expect(detectProposalDrift(proposal.candidates[0]).changed).toBe(false);
    expect(finalizeProposalConsumption(proposal.proposalId)).toBe(true);
    expect(finalizeProposalConsumption(proposal.proposalId)).toBe(false);
  });

  it('consumeProposalForConfirm binds index selection to the snapshot', () => {
    const proposal = makeProposal();
    const bound = consumeProposalForConfirm(proposal.proposalId, { index: 1 });
    expect(bound?.candidate.commandPath).toBe(second);
    expect(bound?.evidenceChanged).toBe(false);
    expect(consumeProposalForConfirm('prop_doesnotexist', { index: 0 })).toBeNull();
  });
});
