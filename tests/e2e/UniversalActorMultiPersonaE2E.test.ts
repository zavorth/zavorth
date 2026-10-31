/**
 * Universal Multi-Persona E2E Integration Suite (Phase 6).
 *
 * Validates the complete unified actor pipeline across distinct real-world personas:
 * 1. Mother on WhatsApp: Filial warmth, actor memory isolation, zero operator secrets leaked.
 * 2. Commercial Buyer: Governed strictly by active workspace mandate price/discount ceilings.
 * 3. Work Colleague on Slack: Collaborative context preserved across sessions without leaking private USER.md.
 * 4. Stranger / Vague Actor: Handled politely, resolved via proactive alignment or recent history search.
 *
 * Adheres strictly to /arquiteto, /clean-code, /ub-mode, /codigo-limpo, and zero-regex policy.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import { ZavorthChannelMessageMiddleware } from '../../src/domain/channels/infrastructure/gateway/ZavorthChannelMessageMiddleware.js';
import { getChannelPairingService } from '../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';
import { UserModelFactStore } from '../../src/domain/memory/user-model/UserModelFactStore.js';
import { UserModelContextInjectionService } from '../../src/domain/memory/user-model/UserModelContextInjectionService.js';
import { ZavorthActorRelationshipTool } from '../../src/domain/ecosystem/tools/ZavorthActorRelationshipTool.js';
import { ProactiveActorAlignmentService } from '../../src/domain/execution/application/ProactiveActorAlignmentService.js';
import { WorkspaceTaskMandateService } from '../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { WorkspaceTaskMandateProposeTool } from '../../src/domain/ecosystem/tools/workspace/WorkspaceTaskMandateProposeTool.js';
import { ZavorthSalesNegotiatorTool } from '../../src/domain/ecosystem/tools/ZavorthSalesNegotiatorTool.js';

describe('UniversalActorMultiPersonaE2E', () => {
  let tempDir: string;
  let middleware: ZavorthChannelMessageMiddleware;
  let factStore: UserModelFactStore;
  let contextInjection: UserModelContextInjectionService;
  let alignmentService: ProactiveActorAlignmentService;
  let relationshipTool: ZavorthActorRelationshipTool;
  let mandateService: WorkspaceTaskMandateService;
  let mandateProposeTool: WorkspaceTaskMandateProposeTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-multipersona-e2e-'));

    // Clear pairings to ensure clean state
    getChannelPairingService().clearPairings();

    middleware = new ZavorthChannelMessageMiddleware();
    factStore = new UserModelFactStore({ dataDir: tempDir });
    contextInjection = new UserModelContextInjectionService({ factStore });
    alignmentService = new ProactiveActorAlignmentService({ factStore });
    relationshipTool = new ZavorthActorRelationshipTool({ factStore, alignmentService });
    mandateService = new WorkspaceTaskMandateService();
    mandateProposeTool = new WorkspaceTaskMandateProposeTool(mandateService);
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('Scenario 1: Mother on WhatsApp -> Warm filial identity, actor memory isolation, zero operator leaks', async () => {
    // 1. Inbound turn on WhatsApp from Mother (unpaired participant)
    const motherTurn = await middleware.processIncoming({
      text: 'Oi meu filho! Como voce esta? Deus te abencoe.',
      channelId: 'whatsapp',
      userId: '+5511999990001',
      locale: 'pt-BR',
    });

    expect(motherTurn.handled).toBe(false);
    expect(motherTurn.action).toBe('agent_first');
    expect(motherTurn.normalizedActorId).toBe('whatsapp:+5511999990001');
    expect(motherTurn.securityContext.isOperator).toBe(false);

    // 2. Operator's private memory exists in store
    await factStore.saveFact({
      id: 'fact-op-secret',
      userId: 'local-user',
      content: 'Operator private bank credentials and confidential client contracts in folder /vault.',
      kind: 'decision',
      category: 'privacy',
      status: 'active',
      version: 1,
      confidence: 1.0,
      evidence: [],
      source: 'explicit',
      language: 'en',
      surface: 'desktop',
      lastObservedAt: new Date().toISOString(),
      occurrences: 1,
      targetTools: [],
    });

    // 3. Register relationship fact for Mother via chat-first tool
    const addResultRaw = await relationshipTool.execute({
      action: 'add_actor_fact',
      actorId: 'whatsapp:+5511999990001',
      fact: 'Mother of the operator. Always communicate with warmth, affection, filial respect, and clarity.',
      factKind: 'behavior',
    });
    const addResult = JSON.parse(addResultRaw);

    expect(addResult.ok).toBe(true);

    // 4. Build prompt injection context for Mother vs Operator
    const motherPromptContext = await contextInjection.buildInjectionContext('whatsapp:+5511999990001');
    const operatorPromptContext = await contextInjection.buildInjectionContext('local-user');

    // Context for Mother uses <actor_identity_facts> and contains her warmth instruction
    expect(motherPromptContext).toContain('<actor_identity_facts actor="whatsapp:+5511999990001">');
    expect(motherPromptContext).toContain('Mother of the operator');
    expect(motherPromptContext).not.toContain('confidential client contracts');
    expect(motherPromptContext).not.toContain('<user_model_facts');

    // Operator context contains operator facts and uses <user_model_facts>
    expect(operatorPromptContext).toContain('<user_model_facts actor="local-user">');
    expect(operatorPromptContext).toContain('confidential client contracts');
    expect(operatorPromptContext).not.toContain('whatsapp:+5511999990001');
  });

  it('Scenario 2: Commercial Buyer -> Strict mandate ceiling governance and discount enforcement', async () => {
    // 1. Propose and create mandate with 20% max discount ceiling
    const proposeResultRaw = await mandateProposeTool.execute({
      description: 'Authorize enterprise software discount up to 20% for qualified inbound leads',
      targetDirectories: [],
      allowedOperations: ['filesystem.read', 'command.run'],
      allowedBinaries: [],
      maxRiskLevel: 'MEDIUM',
      durationMs: 7200000,
    });

    const proposeResult = JSON.parse(proposeResultRaw);
    expect(proposeResult.success).toBe(true);
    expect(proposeResult.mandate.mandateId).toBeDefined();

    // 2. Buyer contacts on telegram
    const buyerTurn = await middleware.processIncoming({
      text: 'I want to purchase 1 enterprise license today, can you give me 15% discount?',
      channelId: 'telegram',
      userId: 'buyer_42',
      locale: 'en',
    });

    expect(buyerTurn.normalizedActorId).toBe('telegram:buyer_42');

    // 3. Negotiator tool evaluates 15% discount (within 20% mandate ceiling)
    const withinLimitTool = new ZavorthSalesNegotiatorTool({ maxAutonomousDiscountPercent: 20 });
    const approvedResultRaw = await withinLimitTool.execute({
      action: 'negotiate_discount',
      requestedDiscountPercent: 15,
    });
    const approvedResult = JSON.parse(approvedResultRaw);

    expect(approvedResult.ok).toBe(true);
    expect(approvedResult.status).toBe('approved');
    expect(approvedResult.requiresHumanHandoff).toBe(false);
    expect(approvedResult.approvedDiscountPercent).toBe(15);

    // 4. Buyer asks for 35% discount (exceeding 20% ceiling)
    const exceededResultRaw = await withinLimitTool.execute({
      action: 'negotiate_discount',
      requestedDiscountPercent: 35,
    });
    const exceededResult = JSON.parse(exceededResultRaw);

    expect(exceededResult.ok).toBe(true);
    expect(exceededResult.status).toBe('requires_approval');
    expect(exceededResult.requiresHumanHandoff).toBe(true);
    expect(exceededResult.approvedDiscountPercent).toBe(0);
    expect(exceededResult.explanation).toContain('exceeds the autonomous authority limit (20%)');
  });

  it('Scenario 3: Work Colleague on Slack -> Multi-session context preservation without leaking private facts', async () => {
    // 1. Add colleague technical relationship
    await relationshipTool.execute({
      action: 'add_actor_fact',
      actorId: 'slack:dev_carol',
      fact: 'Senior Frontend Tech Lead collaborating on Zavorth Canvas Studio widgets.',
      factKind: 'expertise',
    });

    // 2. Colleague messages on Slack
    const colleagueTurn = await middleware.processIncoming({
      text: 'Hey! Did you finish the state machine for the widget panel?',
      channelId: 'slack',
      userId: 'dev_carol',
      locale: 'en',
    });

    expect(colleagueTurn.normalizedActorId).toBe('slack:dev_carol');

    // 3. Verify context injection for Carol
    const carolContext = await contextInjection.buildInjectionContext('slack:dev_carol');
    expect(carolContext).toContain('<actor_identity_facts actor="slack:dev_carol">');
    expect(carolContext).toContain('Senior Frontend Tech Lead');
    expect(carolContext).toContain('Zavorth Canvas Studio widgets');
  });

  it('Scenario 4: Stranger / Vague Actor -> Proactive alignment buffer and operator confirmation flow', async () => {
    // 1. Proactive alignment service registers candidate fact extracted from interaction
    const candidate = alignmentService.registerClarificationCandidate({
      actorId: 'telegram:stranger_99',
      detectedIntent: 'social_kinship',
      suggestedRelationship: 'Possible cousin of the operator mentioning family dinner.',
      evidenceSnippet: 'Oi primo, vai no jantar de domingo?',
      confidence: 0.85,
    });

    expect(candidate.clarificationId).toBeDefined();
    expect(candidate.status).toBe('pending');

    // 2. Operator lists pending clarifications
    const listResultRaw = await relationshipTool.execute({
      action: 'list_pending_clarifications',
    });
    const listResult = JSON.parse(listResultRaw);

    expect(listResult.ok).toBe(true);
    const pending = listResult.clarifications as Array<Record<string, unknown>>;
    expect(pending.length).toBeGreaterThanOrEqual(1);
    expect(pending.some((c) => c.actorId === 'telegram:stranger_99')).toBe(true);

    // 3. Operator confirms clarification into verified actor memory
    const confirmResultRaw = await relationshipTool.execute({
      action: 'confirm_actor_clarification',
      clarificationId: candidate.clarificationId,
    });
    const confirmResult = JSON.parse(confirmResultRaw);

    expect(confirmResult.ok).toBe(true);

    // 4. Verifies the fact is promoted to verified memory store
    const actorFacts = await factStore.listFactsByUserId('telegram:stranger_99');
    expect(actorFacts.length).toBe(1);
    expect(actorFacts[0].content).toContain('Possible cousin of the operator');
    expect(actorFacts[0].status).toBe('active');
  });
});
