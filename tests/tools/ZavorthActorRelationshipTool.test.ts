import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import { ZavorthActorRelationshipTool } from '../../src/domain/ecosystem/tools/ZavorthActorRelationshipTool.js';
import { UserModelFactStore } from '../../src/domain/memory/user-model/UserModelFactStore.js';
import { ProactiveActorAlignmentService } from '../../src/domain/execution/application/ProactiveActorAlignmentService.js';
import { getChannelPairingService } from '../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';

describe('ZavorthActorRelationshipTool & ProactiveActorAlignment', () => {
  let tempDir: string;
  let factStore: UserModelFactStore;
  let alignmentService: ProactiveActorAlignmentService;
  let tool: ZavorthActorRelationshipTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-actor-tool-'));
    factStore = new UserModelFactStore({ dataDir: tempDir });
    alignmentService = new ProactiveActorAlignmentService({ factStore });
    tool = new ZavorthActorRelationshipTool({ factStore, alignmentService });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // safe cleanup
    }
  });

  it('exposes definition compliant with ecosystem tools', () => {
    expect(tool.name).toBe('zavorth_actor_relationship');
    expect(tool.description).toContain('universal actor identities');
    expect(tool.parameters.properties).toHaveProperty('action');
    expect(tool.parameters.properties).toHaveProperty('actorId');
    expect(tool.parameters.properties).toHaveProperty('fact');
  });

  it('adds and lists free-identity semantic facts for an actor (e.g. mother)', async () => {
    const addResultRaw = await tool.execute({
      action: 'add_actor_fact',
      actorId: 'whatsapp:+5511999999999',
      fact: 'Mother of the user. Always reply warmly and give top priority.',
      factKind: 'preference',
    });
    const addResult = JSON.parse(addResultRaw);

    expect(addResult.ok).toBe(true);
    expect(addResult.fact.content).toContain('Mother of the user');
    expect(addResult.fact.userId).toBe('whatsapp:+5511999999999');

    const listResultRaw = await tool.execute({
      action: 'list_actor_facts',
      actorId: 'whatsapp:+5511999999999',
    });
    const listResult = JSON.parse(listResultRaw);

    expect(listResult.ok).toBe(true);
    expect(listResult.totalFacts).toBe(1);
    expect(listResult.facts[0].content).toContain('Always reply warmly');
  });

  it('generates an operator invite code via chat-first flow', async () => {
    const inviteResultRaw = await tool.execute({
      action: 'create_operator_invite',
      durationMs: 60000,
    });
    const inviteResult = JSON.parse(inviteResultRaw);

    expect(inviteResult.ok).toBe(true);
    expect(inviteResult.code).toBeDefined();
    expect(typeof inviteResult.code).toBe('string');
    expect(inviteResult.code.length).toBeGreaterThanOrEqual(4);
  });

  it('revokes operator access cleanly for an actor', async () => {
    const pairing = getChannelPairingService();
    pairing.addAllowlistedUser('telegram', 'colleague_123');

    expect(pairing.isUserPaired('telegram', 'colleague_123')).toBe(true);

    const revokeResultRaw = await tool.execute({
      action: 'revoke_operator_access',
      actorId: 'telegram:colleague_123',
    });
    const revokeResult = JSON.parse(revokeResultRaw);

    expect(revokeResult.ok).toBe(true);
    expect(revokeResult.revoked).toBe(true);
    expect(pairing.isUserPaired('telegram', 'colleague_123')).toBe(false);
  });

  it('supports non-invasive proactive alignment: lists candidates, confirms and commits facts to store', async () => {
    // 1. Ingress detects an unknown actor calling the user "filho" (kinship signal)
    const candidate = alignmentService.registerClarificationCandidate({
      actorId: 'whatsapp:+5511888888888',
      detectedIntent: 'kinship_greeting',
      suggestedRelationship: 'Mother of user (called user "filho")',
      evidenceSnippet: 'Oi meu filho, tudo bem com você?',
      confidence: 0.95,
    });

    expect(candidate.status).toBe('pending');

    // 2. The operator checks pending clarifications via chat-first tool
    const listResultRaw = await tool.execute({
      action: 'list_pending_clarifications',
    });
    const listResult = JSON.parse(listResultRaw);

    expect(listResult.ok).toBe(true);
    expect(listResult.totalPending).toBe(1);
    expect(listResult.clarifications[0].clarificationId).toBe(candidate.clarificationId);

    // 3. The operator confirms and provides custom behavioral guidance
    const confirmResultRaw = await tool.execute({
      action: 'confirm_actor_clarification',
      clarificationId: candidate.clarificationId,
      fact: 'Mother of the user. Always reply warmly and notify the operator immediately.',
    });
    const confirmResult = JSON.parse(confirmResultRaw);

    expect(confirmResult.ok).toBe(true);
    expect(confirmResult.clarification.status).toBe('confirmed');

    // 4. Verify the confirmed relationship is now an active permanent fact in UserModelFactStore
    const storedFacts = await factStore.listFactsByUserId('whatsapp:+5511888888888');
    expect(storedFacts.length).toBe(1);
    expect(storedFacts[0].content).toContain('Always reply warmly and notify the operator immediately.');
  });
});
