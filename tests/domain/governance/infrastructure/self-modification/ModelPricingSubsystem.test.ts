import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ModelPricingSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.js';
import { DynamicModelCatalogService } from '../../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { DynamicCostEstimator } from '../../../../../src/domain/governance/pricing/DynamicCostEstimator.js';
import { createDefaultSubsystemRegistry } from '../../../../../src/domain/governance/infrastructure/self-modification/createDefaultSubsystemRegistry.js';
import { SystemConfigTool } from '../../../../../src/domain/ecosystem/tools/SystemConfigTool.js';

describe('ModelPricingSubsystem', () => {
  let tmpDir: string;
  let persistencePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pricing-test-'));
    persistencePath = path.join(tmpDir, 'model-pricing.json');
    DynamicModelCatalogService.invalidateCache();
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignored
    }
  });

  it('describes pricing subsystem with summary, state and schema', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });
    const description = subsystem.describe();

    expect(description.summary).toContain('Manages token pricing rates');
    expect(description.state).toBeDefined();
    expect(description.state.totalOverrides).toBe(0);
    expect(description.changeSchema.properties).toHaveProperty('operation');
    expect(description.changeSchema.properties).toHaveProperty('inputPerMillionUsd');
    expect(description.changeSchema.properties).toHaveProperty('outputPerMillionUsd');
  });

  it('validates operation, providerId, modelId and rate constraints strictly', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });

    // Invalid operation
    const invalidOp = subsystem.validate({ operation: 'unknown' });
    expect(invalidOp.ok).toBe(false);

    // Missing provider and model
    const missingFields = subsystem.validate({ operation: 'set' });
    expect(missingFields.ok).toBe(false);

    // Negative rates
    const negativeRates = subsystem.validate({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-test',
      inputPerMillionUsd: -1.5,
      outputPerMillionUsd: 5.0,
    });
    expect(negativeRates.ok).toBe(false);

    // Valid change
    const valid = subsystem.validate({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-4-argon',
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5.0,
      cacheReadPerMillionUsd: 0.3125,
      contextWindowTokens: 1048576,
      notes: 'Official Google Cloud Pricing 2026',
    });
    expect(valid.ok).toBe(true);

    const invalidSource = subsystem.validate({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-test',
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5.0,
      source: 'untrusted-source',
    });
    expect(invalidSource.ok).toBe(false);
  });

  it('applies pricing override, persists to disk, and updates DynamicModelCatalogService live', () => {
    let notifiedRecord: unknown = null;
    const subsystem = new ModelPricingSubsystem({
      persistencePath,
      onUpdated: (rec) => {
        notifiedRecord = rec;
      },
    });

    const result = subsystem.apply({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-4-argon',
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5.0,
      cacheReadPerMillionUsd: 0.3125,
      contextWindowTokens: 1048576,
      notes: 'Official Google documentation',
    });

    expect(result.success).toBe(true);
    expect(notifiedRecord).not.toBeNull();

    // Verify retrieval via subsystem
    const queried = subsystem.getPricing('google', 'gemini-4-argon');
    expect(queried).not.toBeNull();
    expect(queried?.rates.inputPerMillionUsd).toBe(1.25);
    expect(queried?.rates.outputPerMillionUsd).toBe(5.0);

    // Verify live resolution through DynamicModelCatalogService & DynamicCostEstimator
    const catalogModel = DynamicModelCatalogService.getModel('gemini-4-argon', 'google');
    expect(catalogModel).not.toBeNull();
    expect(catalogModel?.cost?.input).toBe(1.25);
    expect(catalogModel?.cost?.output).toBe(5.0);

    const costCalc = DynamicCostEstimator.calculate({
      modelId: 'gemini-4-argon',
      providerId: 'google',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(costCalc.totalCostUsd).toBe(6.25); // 1.25 + 5.00

    // Verify persistence on disk
    expect(fs.existsSync(persistencePath)).toBe(true);
    const persisted = JSON.parse(fs.readFileSync(persistencePath, 'utf8'));
    expect(persisted.length).toBe(1);
    expect(persisted[0].modelId).toBe('gemini-4-argon');
  });

  it('hot-reloads a valid persisted override without restarting the process', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });

    fs.writeFileSync(
      persistencePath,
      JSON.stringify([
        {
          providerId: 'google',
          modelId: 'gemini-4-argon',
          rates: {
            inputPerMillionUsd: 2.5,
            outputPerMillionUsd: 7.5,
          },
          source: 'user_override',
          updatedAt: '2026-11-14T00:00:00.000Z',
        },
      ]),
      'utf8',
    );

    expect(subsystem.getOverride('google', 'gemini-4-argon')?.rates.inputPerMillionUsd).toBe(2.5);
    expect(subsystem.getPersistenceState().status).toBe('ready');
  });

  it('keeps the last valid override when the persisted file becomes malformed', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-4-argon',
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5,
    });

    fs.writeFileSync(persistencePath, '{ invalid json', 'utf8');

    expect(subsystem.getOverride('google', 'gemini-4-argon')?.rates.inputPerMillionUsd).toBe(1.25);
    expect(subsystem.getPersistenceState()).toMatchObject({
      status: 'stale',
      error: expect.any(String),
    });
  });

  it('keeps the last valid override when persisted context window tokens are invalid', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'google',
      modelId: 'gemini-4-argon',
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5,
      contextWindowTokens: 2048,
    });

    fs.writeFileSync(
      persistencePath,
      JSON.stringify([
        {
          providerId: 'google',
          modelId: 'gemini-4-argon',
          rates: {
            inputPerMillionUsd: 2.5,
            outputPerMillionUsd: 7.5,
          },
          contextWindowTokens: '2048',
          source: 'user_override',
          updatedAt: '2026-11-21T00:00:00.000Z',
        },
      ]),
      'utf8',
    );

    expect(subsystem.getOverride('google', 'gemini-4-argon')).toMatchObject({
      contextWindowTokens: 2048,
      rates: {
        inputPerMillionUsd: 1.25,
        outputPerMillionUsd: 5,
      },
    });
    expect(subsystem.getPersistenceState()).toMatchObject({
      status: 'stale',
      error: expect.any(String),
    });
  });

  it('removes and resets pricing overrides correctly', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });

    subsystem.apply({
      operation: 'set',
      providerId: 'openai',
      modelId: 'gpt-4o-custom',
      inputPerMillionUsd: 2.0,
      outputPerMillionUsd: 8.0,
    });
    subsystem.apply({
      operation: 'set',
      providerId: 'openai',
      modelId: 'o3-custom',
      inputPerMillionUsd: 1.0,
      outputPerMillionUsd: 4.0,
    });

    expect(subsystem.listOverrides().length).toBe(2);

    // Remove one
    const removeRes = subsystem.apply({
      operation: 'remove',
      providerId: 'openai',
      modelId: 'gpt-4o-custom',
    });
    expect(removeRes.success).toBe(true);
    expect(subsystem.listOverrides().length).toBe(1);

    // Reset remaining for provider
    const resetRes = subsystem.apply({
      operation: 'reset',
      providerId: 'openai',
    });
    expect(resetRes.success).toBe(true);
    expect(subsystem.listOverrides().length).toBe(0);
  });

  it('snapshots and restores pricing overrides without regression', () => {
    const subsystem = new ModelPricingSubsystem({ persistencePath });

    subsystem.apply({
      operation: 'set',
      providerId: 'deepseek',
      modelId: 'deepseek-v3',
      inputPerMillionUsd: 0.14,
      outputPerMillionUsd: 0.28,
    });

    const snap = subsystem.snapshot();
    expect(snap.records).toBeDefined();

    subsystem.apply({
      operation: 'reset',
    });
    expect(subsystem.listOverrides().length).toBe(0);

    // Restore
    subsystem.restore(snap);
    expect(subsystem.listOverrides().length).toBe(1);
    expect(subsystem.getPricing('deepseek', 'deepseek-v3')?.rates.outputPerMillionUsd).toBe(0.28);
  });

  it('integrates seamlessly with SystemConfigTool in chat-first workflows', async () => {
    const registry = createDefaultSubsystemRegistry({
      pricingOptions: { persistencePath },
    });
    const tool = new SystemConfigTool({ registry });

    // 1. Discover registered subsystems
    const listRaw = await tool.execute({ action: 'list' });
    const listRes = JSON.parse(listRaw);
    const pricingSub = listRes.subsystems.find((s: { id: string }) => s.id === 'pricing');
    expect(pricingSub).toBeDefined();

    // 2. Chat-first inspection: get current pricing state
    const getRaw = await tool.execute({ action: 'get', subsystemId: 'pricing' });
    const getRes = JSON.parse(getRaw);
    expect(getRes.subsystemId).toBe('pricing');
    expect(getRes.state.totalOverrides).toBe(0);

    // 3. Chat-first mutation: propose a pricing rate update
    const proposeRaw = await tool.execute({
      action: 'propose',
      subsystemId: 'pricing',
      change: {
        operation: 'set',
        providerId: 'anthropic',
        modelId: 'claude-3-7-sonnet',
        inputPerMillionUsd: 3.0,
        outputPerMillionUsd: 15.0,
        cacheReadPerMillionUsd: 0.3,
        contextWindowTokens: 200000,
        notes: 'Anthropic Official 2026',
      },
      rationale: 'User requested updating Claude 3.7 Sonnet rates from chat.',
      expectedOutcome: 'Claude 3.7 Sonnet tokens will be metered at $3/$15 per million.',
    });
    const proposeRes = JSON.parse(proposeRaw);
    expect(proposeRes.approvalId).toBeDefined();
    expect(['auto_approved', 'pending']).toContain(proposeRes.status);

    // 4. Chat-first application: apply the proposal
    const applyRaw = await tool.execute({
      action: 'apply',
      approvalId: proposeRes.approvalId,
    });
    const applyRes = JSON.parse(applyRaw);
    expect(applyRes.status).toBe('success');

    // 5. Verify the updated state via tool get
    const verifyRaw = await tool.execute({ action: 'get', subsystemId: 'pricing' });
    const verifyRes = JSON.parse(verifyRaw);
    expect(verifyRes.state.totalOverrides).toBe(1);
    expect(verifyRes.state.overrides[0].modelId).toBe('claude-3-7-sonnet');
  });
});
