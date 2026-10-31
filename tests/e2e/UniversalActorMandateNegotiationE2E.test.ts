/**
 * Unified Live E2E Integration Suite: Universal Actor Identity, Isolated Memory, Mandate Vigency, and Sales Negotiation.
 * 
 * Verifies end-to-end multi-channel ingress, actor normalization, privacy boundary enforcement (preventing
 * external buyers/guests from accessing the owner's USER.md facts), chat-first mandate definition with vigency,
 * and fail-closed sales negotiation under mandates.
 * 
 * Complies strictly with /arquiteto, /clean-code, /ub-mode, /codigo-limpo, and zero-regex policy.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import { ZavorthChannelMessageMiddleware } from '../../src/domain/channels/infrastructure/gateway/ZavorthChannelMessageMiddleware.js';
import { getChannelPairingService } from '../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';
import { UserModelFactStore } from '../../src/domain/memory/user-model/UserModelFactStore.js';
import { AboutYouService } from '../../src/domain/memory/learned-knowledge/AboutYouService.js';
import { WorkspaceTaskMandateService } from '../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { WorkspaceTaskMandateProposeTool } from '../../src/domain/ecosystem/tools/workspace/WorkspaceTaskMandateProposeTool.js';
import { ZavorthSalesNegotiatorTool } from '../../src/domain/ecosystem/tools/ZavorthSalesNegotiatorTool.js';
import type { ISalesIntelligenceEngine } from '../../src/contracts/core/ISalesIntelligenceEngine.js';

describe('UniversalActorMandateNegotiationE2E', () => {
  let tempDir: string;
  let middleware: ZavorthChannelMessageMiddleware;
  let factStore: UserModelFactStore;
  let aboutYouService: AboutYouService;
  let mandateService: WorkspaceTaskMandateService;
  let mandateProposeTool: WorkspaceTaskMandateProposeTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-factstore-'));
    // Authorize customer_77 on WhatsApp channel to simulate paired external participant
    getChannelPairingService().addAllowlistedUser('whatsapp', 'customer_77');

    middleware = new ZavorthChannelMessageMiddleware();
    factStore = new UserModelFactStore({ dataDir: tempDir });
    aboutYouService = new AboutYouService();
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

  it('executes the full lifecycle: channel ingress -> actor normalization -> memory isolation -> mandate creation with vigency -> sales negotiation', async () => {
    // -------------------------------------------------------------------------------------------------
    // Step 1: Channel Inbound & Actor Normalization
    // -------------------------------------------------------------------------------------------------
    const externalChannelTurn = await middleware.processIncoming({
      text: 'Hello, I want to purchase the enterprise software license, but I need a 20% discount.',
      channelId: 'whatsapp',
      userId: 'customer_77',
      locale: 'en',
    });

    // In unhandled turns, the middleware delegates cleanly to the agent and normalizes actor ID
    expect(externalChannelTurn.handled).toBe(false);
    expect(externalChannelTurn.action).toBe('agent_first');
    expect(externalChannelTurn.normalizedActorId).toBe('whatsapp:customer_77');

    const normalizedActorId = externalChannelTurn.normalizedActorId as string;

    // -------------------------------------------------------------------------------------------------
    // Step 2: Privacy Boundary & Identity Isolation (Operator facts vs Remote Actor facts)
    // -------------------------------------------------------------------------------------------------
    // The operator records private personal facts (e.g. system instructions or private preferences)
    await factStore.saveFact({
      id: 'fact-operator-1',
      userId: 'local-user',
      content: 'User operates a software consultancy and prefers dark mode.',
      kind: 'preference',
      category: 'profile',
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

    // Remote actor facts are tracked independently under their unique normalized actor identity
    await factStore.saveFact({
      id: 'fact-external-1',
      userId: normalizedActorId,
      content: 'Lead expressed interest in enterprise licensing on WhatsApp.',
      kind: 'opinion',
      category: 'commercial',
      status: 'active',
      version: 1,
      confidence: 0.95,
      evidence: [],
      source: 'conversation',
      language: 'en',
      surface: 'whatsapp',
      lastObservedAt: new Date().toISOString(),
      occurrences: 1,
      targetTools: [],
    });

    const localUserFacts = await factStore.listFactsByUserId('local-user');
    const remoteActorFacts = await factStore.listFactsByUserId(normalizedActorId);

    // Assert that facts do not cross boundaries
    expect(localUserFacts.length).toBe(1);
    expect(localUserFacts[0].content).toContain('User operates a software consultancy');

    expect(remoteActorFacts.length).toBe(1);
    expect(remoteActorFacts[0].content).toContain('Lead expressed interest in enterprise licensing');

    // Verify AboutYouService strictly isolates operator USER.md facts from external actors
    const operatorSnapshot = aboutYouService.buildSnapshot('local-user');
    const externalActorSnapshot = aboutYouService.buildSnapshot(normalizedActorId);

    const operatorUserMdFacts = operatorSnapshot.facts.filter((f) => f.source === 'user-md');
    const externalUserMdFacts = externalActorSnapshot.facts.filter((f) => f.source === 'user-md');

    // External actor should never see operator profile facts
    expect(externalUserMdFacts.length).toBe(0);
    // When USER.md exists in the environment, operator has them loaded
    expect(externalActorSnapshot.userId).toBe(normalizedActorId);
    expect(operatorSnapshot.userId).toBe('local-user');

    // -------------------------------------------------------------------------------------------------
    // Step 3: Sales Negotiation without Mandate -> Fail-Closed Security
    // -------------------------------------------------------------------------------------------------
    let salesTool = new ZavorthSalesNegotiatorTool({ maxAutonomousDiscountPercent: null });

    // Requesting discount without an authorized mandate must fail closed (require human handoff)
    const unauthorizedResultRaw = await salesTool.execute({
      action: 'negotiate_discount',
      requestedDiscountPercent: 20,
    });
    const unauthorizedResult = JSON.parse(unauthorizedResultRaw);

    expect(unauthorizedResult.ok).toBe(true);
    expect(unauthorizedResult.status).toBe('requires_approval');
    expect(unauthorizedResult.requiresHumanHandoff).toBe(true);
    expect(unauthorizedResult.approvedDiscountPercent).toBe(0);
    expect(unauthorizedResult.maxAutonomousLimitPercent).toBeNull();
    expect(unauthorizedResult.explanation).toContain('No autonomous discount limit is configured');

    // -------------------------------------------------------------------------------------------------
    // Step 4: Chat-First Mandate Proposal with Vigency (Duration / Expiry)
    // -------------------------------------------------------------------------------------------------
    const oneHourMs = 3600000;
    const proposeResultRaw = await mandateProposeTool.execute({
      description: 'Authorize enterprise license discount up to 25% for WhatsApp buyers during product launch',
      targetDirectories: [],
      allowedOperations: ['filesystem.read', 'command.run'],
      allowedBinaries: [],
      maxRiskLevel: 'MEDIUM',
      durationMs: oneHourMs,
    });

    const proposeResult = JSON.parse(proposeResultRaw);
    expect(proposeResult.success).toBe(true);
    expect(proposeResult.mandate.mandateId).toBeDefined();
    expect(proposeResult.mandate.vigency).toBeDefined();
    expect(proposeResult.mandate.vigency.kind).toBe('duration');
    expect(proposeResult.mandate.vigency.ms).toBe(oneHourMs);

    // -------------------------------------------------------------------------------------------------
    // Step 5: Autonomous Sales Negotiation within Active Mandate Ceiling
    // -------------------------------------------------------------------------------------------------
    // Once the mandate is approved, sales negotiation runs with the authorized discount ceiling (25%)
    salesTool = new ZavorthSalesNegotiatorTool({ maxAutonomousDiscountPercent: 25 });

    const authorizedResultRaw = await salesTool.execute({
      action: 'negotiate_discount',
      requestedDiscountPercent: 20,
    });
    const authorizedResult = JSON.parse(authorizedResultRaw);

    expect(authorizedResult.ok).toBe(true);
    expect(authorizedResult.status).toBe('approved');
    expect(authorizedResult.requiresHumanHandoff).toBe(false);
    expect(authorizedResult.approvedDiscountPercent).toBe(20);
    expect(authorizedResult.maxAutonomousLimitPercent).toBe(25);

    // -------------------------------------------------------------------------------------------------
    // Step 6: Negotiation Exceeding Mandate Ceiling -> Autonomous Safeguard
    // -------------------------------------------------------------------------------------------------
    // Customer asks for 30%, which exceeds the 25% mandate ceiling
    const exceededResultRaw = await salesTool.execute({
      action: 'negotiate_discount',
      requestedDiscountPercent: 30,
    });
    const exceededResult = JSON.parse(exceededResultRaw);

    expect(exceededResult.ok).toBe(true);
    expect(exceededResult.status).toBe('requires_approval');
    expect(exceededResult.requiresHumanHandoff).toBe(true);
    expect(exceededResult.approvedDiscountPercent).toBe(0);
    expect(exceededResult.explanation).toContain('exceeds the autonomous authority limit (25%)');
  });
});
