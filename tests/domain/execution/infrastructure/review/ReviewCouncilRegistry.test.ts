import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  loadReviewerRegistry,
  mergeReviewerRegistry,
  parseReviewerRegistry,
  REVIEW_COUNCIL_DEFAULT_REGISTRY,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

describe('reviewer registry', () => {
  it('ships five default reviewers with exactly one blind', () => {
    expect(REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers).toHaveLength(5);
    expect(REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers.filter((entry) => entry.blind === true)).toHaveLength(1);
    expect(REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers.every((entry) => entry.objective.length > 20)).toBe(true);
  });

  it('lets the workspace override a default reviewer by id and add new ones', () => {
    const merged = mergeReviewerRegistry(REVIEW_COUNCIL_DEFAULT_REGISTRY, {
      version: 1,
      reviewers: [
        {
          id: 'security',
          name: 'Security Reviewer (workspace)',
          objective: 'Hunt authorization bypass, injection, and data exposure, plus our custom token rules.',
        },
        {
          id: 'migrations',
          name: 'Migration Reviewer',
          objective: 'Check schema migrations for irreversible steps and missing rollback paths.',
        },
      ],
    });

    const security = merged.find((entry) => entry.id === 'security');
    expect(security?.name).toBe('Security Reviewer (workspace)');
    expect(merged.map((entry) => entry.id)).toEqual([
      'correctness',
      'security',
      'regression',
      'policy',
      'robustness',
      'migrations',
    ]);
  });

  it('retires a reviewer without deleting it', () => {
    const merged = mergeReviewerRegistry(REVIEW_COUNCIL_DEFAULT_REGISTRY, {
      version: 1,
      reviewers: [{ id: 'policy', name: 'Policy Reviewer', objective: 'Retired.', enabled: false }],
    });

    expect(merged.map((entry) => entry.id)).not.toContain('policy');
  });

  it('drops malformed entries instead of failing the whole registry', () => {
    const parsed = parseReviewerRegistry({
      version: 1,
      reviewers: [
        { id: 'ok', name: 'OK Reviewer', objective: 'Look for real defects with evidence.' },
        { id: '', name: 'No id', objective: 'Missing id must be dropped.' },
        { name: 'No objective', id: 'no-objective' },
      ],
    });

    expect(parsed?.reviewers.map((entry) => entry.id)).toEqual(['ok']);
  });

  it('loads the merged roster from disk and survives a broken workspace file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'council-registry-'));
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.mkdirSync(path.join(root, '.agents'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'config', 'review-council.json'),
      JSON.stringify({ version: 1, reviewers: [{ id: 'solo', name: 'Solo Reviewer', objective: 'Check everything.' }] }),
      'utf8',
    );
    fs.writeFileSync(path.join(root, '.agents', 'review-council.json'), '{ broken json', 'utf8');

    const loaded = loadReviewerRegistry(root);
    expect(loaded.map((entry) => entry.id)).toEqual(['solo']);

    fs.rmSync(root, { recursive: true, force: true });
  });
});
