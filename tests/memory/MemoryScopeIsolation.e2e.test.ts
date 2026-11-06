/**
 * End-to-end suite of the memory scope (Fase 1.9).
 *
 * The suite runs the plane as the runtime runs it: the real store over a
 * private database, the real evidence service, the real resolver, the real
 * write decision, the real read path with the relevance gate, and the real
 * doctor over the real adapters. Only the authority over projects is a
 * double, because it lives in another process.
 *
 * Every scenario states a property the operator can rely on:
 *
 * - two projects of one operator never see each other's facts;
 * - a fact of the shared scope that provably belongs to one project does not
 *   answer the other project;
 * - a broken classifier loses no write, leaks nothing, and is corrected by
 *   the doctor;
 * - the anchor of a session does not drift when the agent walks elsewhere;
 * - the identity of a scope survives the rename of the folder;
 * - a profile never reads another profile;
 * - the collector demotes a fact nobody uses and never erases it;
 * - the plane is repaired without the operator deciding anything.
 */

import path from 'node:path';
import fs from 'node:fs';

import { MemoryScopeE2EHarness } from './harness/MemoryScopeE2EHarness.js';

/** A run id: the facts of one run never collide with the facts of another. */
const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const userId = (name: string): string => `e2e-${name}-${RUN}`;

describe('Memory scope isolation (end to end)', () => {
  let harness: MemoryScopeE2EHarness;

  beforeEach(async () => {
    harness = await MemoryScopeE2EHarness.create();
  });

  afterEach(() => {
    harness.dispose();
  });

  describe('two projects of one operator', () => {
    it('never lets a project answer with the facts of the other project', async () => {
      const operator = userId('two-projects');
      const apiRoot = harness.rootOf('proj-api');
      const webRoot = harness.rootOf('proj-web');

      harness.setActiveProject('proj-api');
      const apiDecision = await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
      });

      harness.setActiveProject('proj-web');
      const webDecision = await harness.write({
        userId: operator,
        key: 'web_deploy_window',
        value: `The web checkout lives in ${webRoot}\\src\\deploy.ts every Tuesday.`,
      });

      // Each fact landed in the project it belongs to.
      expect(apiDecision.scopeId).toBe(harness.scopeIdOf('proj-api'));
      expect(webDecision.scopeId).toBe(harness.scopeIdOf('proj-web'));

      const inApi = await harness.recall({
        userId: operator,
        query: 'api deploy window friday',
        sessionId: 'session-api',
        cwd: apiRoot,
      });
      const inWeb = await harness.recall({
        userId: operator,
        query: 'api deploy window friday',
        sessionId: 'session-web',
        cwd: webRoot,
      });

      // The fact of the API answers the API...
      expect(inApi.keys).toContain('api_deploy_window');
      expect(inApi.keys).not.toContain('web_deploy_window');
      // ...and the very same question in the other project answers nothing of
      // it. The fact was relevant: it is the scope that keeps it away.
      expect(inWeb.keys).not.toContain('api_deploy_window');
      expect(inWeb.scopes).toEqual([harness.scopeIdOf('proj-web'), harness.profileScopeId]);
    });

    it('keeps a personal fact out of a project that does not own it', async () => {
      const operator = userId('shared-fact');
      const apiRoot = harness.rootOf('proj-api');
      const webRoot = harness.rootOf('proj-web');

      // The machine does not know the folders yet, so the write has no
      // evidence: a classifier that always says "personal" wins.
      harness.setFoldersKnown(false);
      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 1,
        reason: 'the classifier of the test always says personal',
      }));

      const decision = await harness.write({
        userId: operator,
        key: 'api_release_checklist',
        value: `The release checklist of the API lives in ${apiRoot}\\src\\deploy.ts.`,
      });

      // The write was not discarded: the fact is stored, in the shared scope.
      expect(decision.scopeId).toBe(harness.profileScopeId);
      expect(harness.rows(operator)).toHaveLength(1);

      // The facts are back, and the evidence can name the owner.
      harness.setFoldersKnown(true);

      const inApi = await harness.recall({
        userId: operator,
        query: 'api release checklist deploy',
        sessionId: 'session-api',
        cwd: apiRoot,
      });
      const inWeb = await harness.recall({
        userId: operator,
        query: 'api release checklist deploy',
        sessionId: 'session-web',
        cwd: webRoot,
      });

      // The project that owns the fact still answers with it...
      expect(inApi.keys).toContain('api_release_checklist');
      // ...and the other project does not, even though the fact sits in the
      // scope they share.
      expect(inWeb.keys).not.toContain('api_release_checklist');
    });

    it('serves the fact of the operator in every project it owns', async () => {
      const operator = userId('own-fact');
      const apiRoot = harness.rootOf('proj-api');
      const webRoot = harness.rootOf('proj-web');

      // An honest classifier: the operator says it is their own preference.
      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 0.95,
        reason: 'the operator wrote it about themselves',
      }));

      await harness.write({
        userId: operator,
        key: 'editor_preference',
        value: 'The operator writes TypeScript with the strict flag enabled.',
      });

      const inApi = await harness.recall({
        userId: operator,
        query: 'editor preference typescript strict',
        sessionId: 'session-api',
        cwd: apiRoot,
      });
      const inWeb = await harness.recall({
        userId: operator,
        query: 'editor preference typescript strict',
        sessionId: 'session-web',
        cwd: webRoot,
      });

      // No project claims it: it is the fact of the operator, and it answers
      // wherever the operator works.
      expect(inApi.keys).toContain('editor_preference');
      expect(inWeb.keys).toContain('editor_preference');
    });
  });

  describe('the broken classifier', () => {
    it('is detected and re-homed by the doctor, without erasing the fact', async () => {
      const operator = userId('broken-classifier');
      const apiRoot = harness.rootOf('proj-api');
      const webRoot = harness.rootOf('proj-web');

      harness.setFoldersKnown(false);
      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 1,
        reason: 'the classifier of the test is broken',
      }));

      await harness.write({
        userId: operator,
        key: 'api_release_checklist',
        value: `The release checklist of the API lives in ${apiRoot}\\src\\deploy.ts.`,
      });
      harness.setFoldersKnown(true);

      const audit = await harness.doctor.audit({ userId: operator });
      const finding = audit.findings.find((entry) => entry.id === 'profile-project-fact');
      expect(finding?.status).toBe('warning');

      const repaired = await harness.doctor.repair({ userId: operator });
      expect(repaired.repairs.map((repair) => repair.action)).toContain('demote-to-project');

      // The fact moved to the project it describes, and it is still there.
      const rows = harness.rows(operator);
      expect(rows).toHaveLength(1);
      expect(rows[0].scopeId).toBe(harness.scopeIdOf('proj-api'));
      expect(rows[0].deletedAt).toBeNull();

      const inApi = await harness.recall({
        userId: operator,
        query: 'api release checklist deploy',
        sessionId: 'session-api',
        cwd: apiRoot,
      });
      const inWeb = await harness.recall({
        userId: operator,
        query: 'api release checklist deploy',
        sessionId: 'session-web',
        cwd: webRoot,
      });

      expect(inApi.keys).toContain('api_release_checklist');
      expect(inWeb.keys).not.toContain('api_release_checklist');
    });

    it('never costs the operator a write', async () => {
      const operator = userId('no-lost-write');
      const apiRoot = harness.rootOf('proj-api');

      harness.setFoldersKnown(false);
      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 1,
        reason: 'the classifier of the test is broken',
      }));

      const decision = await harness.write({
        userId: operator,
        key: 'api_release_checklist',
        value: `The release checklist of the API lives in ${apiRoot}\\src\\deploy.ts.`,
      });

      // A wrong scope is not a lost fact: the write is stored, and the
      // decision that placed it travels with it.
      expect(decision.scopeId).toBe(harness.profileScopeId);
      const rows = harness.rows(operator);
      expect(rows).toHaveLength(1);
      expect(rows[0].key).toBe('api_release_checklist');
    });
  });

  describe('the anchor of a session', () => {
    it('does not drift when the agent walks into another folder', async () => {
      const operator = userId('no-drift');
      const apiRoot = harness.rootOf('proj-api');
      const webRoot = harness.rootOf('proj-web');

      harness.setActiveProject('proj-api');
      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
      });
      harness.setActiveProject('proj-web');
      await harness.write({
        userId: operator,
        key: 'web_deploy_window',
        value: `The web checkout lives in ${webRoot}\\src\\deploy.ts every Tuesday.`,
      });

      const anchor = await harness.anchorService.anchorFor({
        sessionId: 'session-walker',
        surface: 'cli',
        profileId: harness.profileId,
        cwd: apiRoot,
      });

      // The agent opens the folder of the other project in the middle of the
      // session: the anchor does not move.
      const afterWalk = await harness.anchorService.anchorFor({
        sessionId: 'session-walker',
        surface: 'cli',
        profileId: harness.profileId,
        cwd: webRoot,
      });
      expect(afterWalk.canonicalScopeId).toBe(anchor.canonicalScopeId);
      expect(afterWalk.canonicalScopeId).toBe(harness.scopeIdOf('proj-api'));

      const read = await harness.recall({
        userId: operator,
        query: 'deploy window checkout friday',
        sessionId: 'session-walker',
        cwd: webRoot,
      });

      // The session still answers with its own project and nothing else.
      expect(read.scopes).toEqual([harness.scopeIdOf('proj-api'), harness.profileScopeId]);
      expect(read.keys).toContain('api_deploy_window');
      expect(read.keys).not.toContain('web_deploy_window');
    });

    it('reports the session that wrote outside its anchor', async () => {
      const operator = userId('drift');
      const apiRoot = harness.rootOf('proj-api');

      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
        sessionId: 'session-drifter',
      });

      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 0.95,
        reason: 'the classifier of the test says personal',
      }));
      await harness.write({
        userId: operator,
        key: 'editor_preference',
        value: 'The operator writes TypeScript with the strict flag enabled.',
        sessionId: 'session-drifter',
      });

      const report = await harness.doctor.audit({ userId: operator });
      const finding = report.findings.find((entry) => entry.id === 'scope-drift');
      expect(finding?.status).toBe('error');
    });
  });

  describe('the identity of a scope', () => {
    it('survives the rename of the folder', async () => {
      const operator = userId('rename');
      const apiRoot = harness.rootOf('proj-api');

      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
      });

      const before = await harness.anchorService.anchorFor({
        sessionId: 'session-before-rename',
        surface: 'cli',
        profileId: harness.profileId,
        cwd: apiRoot,
      });

      const renamedRoot = path.join(path.dirname(apiRoot), 'api-renamed');
      fs.renameSync(apiRoot, renamedRoot);
      harness.renameProject('proj-api', renamedRoot);

      // The folder moved, the project did not: the scope is the same one.
      const after = await harness.anchorService.anchorFor({
        sessionId: 'session-after-rename',
        surface: 'cli',
        profileId: harness.profileId,
        cwd: renamedRoot,
      });
      expect(after.canonicalScopeId).toBe(before.canonicalScopeId);

      // And the fact written before the move is still the fact of that scope.
      const rows = harness.rows(operator);
      expect(rows).toHaveLength(1);
      expect(rows[0].scopeId).toBe(before.canonicalScopeId);

      const read = await harness.recall({
        userId: operator,
        query: 'api deploy window friday',
        sessionId: 'session-after-rename',
        cwd: renamedRoot,
      });
      expect(read.keys).toContain('api_deploy_window');
    });
  });

  describe('the boundary between profiles', () => {
    it('never reads the facts of another profile', async () => {
      const operator = userId('boundary');

      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${harness.rootOf('proj-api')}\\src\\deploy.ts every Friday.`,
      });

      const anchorOfOtherProfile = await harness.anchorService.anchorFor({
        sessionId: 'session-other-profile',
        surface: 'cli',
        profileId: 'p2',
        cwd: harness.rootOf('proj-api'),
      });
      const scopes = harness.resolver.recallScopeIds(anchorOfOtherProfile.scope);

      expect(scopes).toEqual(['project:p2/proj-api@anchor', 'profile:p2@profile']);

      // The same actor, the same folder, another profile: the facts of the
      // first profile are not in reach.
      const read = await harness.bridge.recall(
        'api deploy window friday',
        operator,
        scopes,
      );
      expect(read.memories.map((memory) => memory.key)).not.toContain('api_deploy_window');
    });
  });

  describe('the collector of unused facts', () => {
    it('demotes a personal fact nobody used and keeps it recoverable', async () => {
      const operator = userId('collector');

      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 0.95,
        reason: 'the operator wrote it about themselves',
      }));

      await harness.write({
        userId: operator,
        key: 'legacy_ticket_triage',
        value: 'The operator triages legacy tickets by hand every Monday.',
      });

      // A hundred days later nobody asked for the fact.
      harness.advanceClock(100);

      const report = await harness.doctor.repair({ userId: operator });
      const finding = report.findings.find((entry) => entry.id === 'stale-personal-fact');
      expect(finding?.status).toBe('warning');
      expect(finding?.repaired).toBe(true);

      const rows = harness.rows(operator);
      // The fact was demoted, not erased: the row is still there.
      expect(rows).toHaveLength(1);
      expect(rows[0].key).toBe('legacy_ticket_triage');
      expect(rows[0].deletedAt).not.toBeNull();
    });

    it('keeps a personal fact that was used inside the window', async () => {
      const operator = userId('collector-used');

      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 0.95,
        reason: 'the operator wrote it about themselves',
      }));

      await harness.write({
        userId: operator,
        key: 'fresh_release_channel',
        value: 'The operator publishes the fresh release to the blue channel every Friday.',
      });

      harness.advanceClock(100);
      // The fact answered a read: that is a use, and the use dates it.
      await harness.memoryService.bumpRecallCount(
        operator,
        'fresh_release_channel',
        [harness.profileScopeId],
      );

      const report = await harness.doctor.repair({ userId: operator });
      const finding = report.findings.find((entry) => entry.id === 'stale-personal-fact');
      expect(finding?.status).toBe('ok');

      const rows = harness.rows(operator);
      expect(rows).toHaveLength(1);
      expect(rows[0].deletedAt).toBeNull();
      expect(rows[0].lastRecalledAt).not.toBeNull();
    });

    it('dates the use of a fact the read path served', async () => {
      const operator = userId('collector-hit');
      const apiRoot = harness.rootOf('proj-api');

      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
      });

      const read = await harness.recall({
        userId: operator,
        query: 'api deploy window friday',
        sessionId: 'session-reader',
        cwd: apiRoot,
      });
      expect(read.keys).toContain('api_deploy_window');

      // The fact the operator was served is a fact that was used: the plane
      // records the hit, and the collector will not demote it.
      const rows = harness.rows(operator);
      expect(rows).toHaveLength(1);
      expect(rows[0].recallCount).toBe(1);
      expect(rows[0].lastRecalledAt).not.toBeNull();
    });

    it('leaves a fact of a project alone: it belongs to the project', async () => {
      const operator = userId('collector-project');
      const apiRoot = harness.rootOf('proj-api');

      await harness.write({
        userId: operator,
        key: 'api_deploy_window',
        value: `The API deploys from ${apiRoot}\\src\\deploy.ts every Friday.`,
      });

      harness.advanceClock(200);
      const report = await harness.doctor.repair({ userId: operator });
      const finding = report.findings.find((entry) => entry.id === 'stale-personal-fact');
      expect(finding?.status).toBe('ok');
      expect(harness.rows(operator)[0].deletedAt).toBeNull();
    });
  });

  describe('the governance of memory', () => {
    it('repairs the plane without asking the operator anything', async () => {
      const operator = userId('zero-intervention');
      const apiRoot = harness.rootOf('proj-api');

      harness.setFoldersKnown(false);
      harness.setClassifier(async () => ({
        level: 'profile',
        confidence: 1,
        reason: 'the classifier of the test is broken',
      }));
      await harness.write({
        userId: operator,
        key: 'api_release_checklist',
        value: `The release checklist of the API lives in ${apiRoot}\\src\\deploy.ts.`,
      });
      harness.setFoldersKnown(true);

      const audit = await harness.doctor.audit({ userId: operator });

      // Every finding states a command the operator can run, or nothing at
      // all. The plane never asks a question and never asks for a decision.
      for (const finding of audit.findings) {
        expect(
          finding.remediation === null ||
            finding.remediation.startsWith('Run `zavorth doctor --fix`'),
        ).toBe(true);
      }

      // The repair happens by itself: no approval, no configuration.
      const repaired = await harness.doctor.repair({ userId: operator });
      const unresolved = repaired.findings.filter(
        (finding) => finding.status !== 'ok' && !finding.repaired,
      );
      expect(unresolved).toEqual([]);
      expect(repaired.repairs.length).toBeGreaterThan(0);
    });
  });
});
