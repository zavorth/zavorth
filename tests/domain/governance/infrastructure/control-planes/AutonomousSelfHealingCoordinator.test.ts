import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import {
  AutonomousSelfHealingCoordinator,
  type CognitiveSelfHealingSynthesizer,
} from '../../../../../src/domain/governance/infrastructure/control-planes/AutonomousSelfHealingCoordinator.js';
import {
  SelfModCanaryMonitor,
  type SelfHealingDiagnostic,
} from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModCanaryMonitor.js';
import {
  getSystemLifecycleBus,
  SystemLifecycleBus,
} from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { DynamicModuleHotLoader } from '../../../../../src/domain/governance/infrastructure/control-planes/DynamicModuleHotLoader.js';
import { ServiceRegistry } from '../../../../../src/bootstrap/ServiceRegistry.js';
import { UiExtensionRegistry } from '../../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';

describe('AutonomousSelfHealingCoordinator Unit Suite', () => {
  const lifecycleBus = getSystemLifecycleBus();
  const testDir = path.resolve(process.cwd(), 'tmp', `test-selfheal-${Date.now()}`);

  beforeEach(() => {
    fs.mkdirSync(testDir, { recursive: true });
    AutonomousSelfHealingCoordinator.setInstanceForTesting(null);
  });

  afterEach(() => {
    AutonomousSelfHealingCoordinator.setInstanceForTesting(null);
    try {
      if (fs.existsSync(testDir)) {
        fs.rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignored in test cleanup
    }
  });

  it('triggers autonomous closed-loop self-heal when canary fails and ratifies fix', async () => {
    const targetFile = path.join(testDir, 'DynamicSelfHealComponent.js');
    const buggyCode = 'export const componentVersion = "buggy-v1";';
    const fixedCode = 'export const componentVersion = "fixed-v2";';
    fs.writeFileSync(targetFile, buggyCode, 'utf8');

    let healStartedPayload: unknown = null;
    let healSucceededPayload: unknown = null;

    lifecycleBus.subscribe('selfmod:auto_heal_started', (event) => {
      healStartedPayload = event;
    });

    lifecycleBus.subscribe('selfmod:auto_heal_succeeded', (event) => {
      healSucceededPayload = event;
    });

    const synthesizer: CognitiveSelfHealingSynthesizer = async (diagnostic, context) => {
      expect(diagnostic.previewId).toBe('test-preview-123');
      expect(context.attempt).toBe(1);
      return {
        changes: [
          {
            relativePath: path.relative(process.cwd(), targetFile).replace(/\\/g, '/'),
            content: fixedCode,
          },
        ],
        explanation: 'Fixed version string to v2',
      };
    };

    const coordinator = new AutonomousSelfHealingCoordinator({
      maxHealAttempts: 2,
      lifecycleBus,
      projectRoot: process.cwd(),
      synthesizer,
      autoStart: false,
    });

    const canaryMonitor = SelfModCanaryMonitor.getInstance();

    // Trigger canary failure
    const canaryResult = await canaryMonitor.startCanary({
      previewId: 'test-preview-123',
      incidentId: 'incident-unit-test-1',
      durationMs: 50,
      onRollback: async () => {
        // Rollback simulation
      },
      healthcheck: () => false, // triggers canary failure
    });

    expect(canaryResult.passed).toBe(false);
    expect(canaryResult.diagnostic).toBeDefined();

    // Pass diagnostic to coordinator
    const healed = await coordinator.handleCanaryFailure({
      previewId: 'test-preview-123',
      reason: 'Canary active healthcheck function returned false',
      diagnostic: canaryResult.diagnostic,
    });

    expect(healed).toBe(true);
    expect(healStartedPayload).toMatchObject({
      incidentId: 'incident-unit-test-1',
      attempt: 1,
      maxAttempts: 2,
    });
    expect(healSucceededPayload).toMatchObject({
      incidentId: 'incident-unit-test-1',
      attempt: 1,
    });

    // Content was updated on disk
    const contentOnDisk = fs.readFileSync(targetFile, 'utf8');
    expect(contentOnDisk).toBe(fixedCode);
  }, 40000);

  it('circuit breaker prevents infinite loops by exhausting after max attempts', async () => {
    let exhaustedPayload: unknown = null;
    lifecycleBus.subscribe('selfmod:auto_heal_exhausted', (event) => {
      exhaustedPayload = event;
    });

    // Synthesizer always returns changes that will still fail
    const synthesizer: CognitiveSelfHealingSynthesizer = async () => {
      return {
        changes: [
          {
            relativePath: path.join(testDir, 'UnfixableComponent.js'),
            content: 'export const broken = true;',
          },
        ],
      };
    };

    const coordinator = new AutonomousSelfHealingCoordinator({
      maxHealAttempts: 2,
      cooldownMs: 0,
      lifecycleBus,
      synthesizer,
      autoStart: false,
    });

    const dummyDiagnostic: SelfHealingDiagnostic = {
      previewId: 'unfixable-preview',
      incidentId: 'incident-circuit-breaker-test',
      triggeredAt: new Date().toISOString(),
      reason: 'Persistent fatal crash',
      rolledBack: true,
      errors: ['Fatal error in unfixable component'],
    };

    // Attempt 1: fails
    coordinator['sandbox'].validateChanges = async () => ({
      passes: false,
      results: [{ name: 'test', passes: false, detail: 'Failed syntax check', durationMs: 5 }],
    });

    const result1 = await coordinator.handleCanaryFailure({
      previewId: 'unfixable-preview',
      reason: 'Persistent fatal crash',
      diagnostic: dummyDiagnostic,
    });
    expect(result1).toBe(false);
    expect(coordinator.getIncidentAttempts('incident-circuit-breaker-test')).toBe(1);

    // Attempt 2: fails -> hits maxAttempts (2)
    const result2 = await coordinator.handleCanaryFailure({
      previewId: 'unfixable-preview',
      reason: 'Persistent fatal crash',
      diagnostic: dummyDiagnostic,
    });
    expect(result2).toBe(false);
    expect(coordinator.getIncidentAttempts('incident-circuit-breaker-test')).toBe(2);
    expect(exhaustedPayload).toMatchObject({
      incidentId: 'incident-circuit-breaker-test',
      totalAttempts: 2,
    });

    // Attempt 3: immediately rejected by circuit breaker without running synthesizer
    let synthesizerCalled = false;
    coordinator.setSynthesizer(async () => {
      synthesizerCalled = true;
      return { changes: [] };
    });

    const result3 = await coordinator.handleCanaryFailure({
      previewId: 'unfixable-preview',
      reason: 'Persistent fatal crash',
      diagnostic: dummyDiagnostic,
    });
    expect(result3).toBe(false);
    expect(synthesizerCalled).toBe(false);
  });

  it('rejects candidate changes that fail sandbox validation before touching disk', async () => {
    const targetFile = path.join(testDir, 'ProtectedComponent.ts');
    const initialContent = 'export const valid = 123;';
    fs.writeFileSync(targetFile, initialContent, 'utf8');

    const synthesizer: CognitiveSelfHealingSynthesizer = async () => {
      return {
        changes: [
          {
            relativePath: targetFile,
            content: 'export const invalidSyntax = ;;; broken',
          },
        ],
      };
    };

    const coordinator = new AutonomousSelfHealingCoordinator({
      maxHealAttempts: 1,
      lifecycleBus,
      synthesizer,
      autoStart: false,
    });

    // Force sandbox failure
    coordinator['sandbox'].validateChanges = async () => ({
      passes: false,
      results: [
        {
          name: 'tsc',
          passes: false,
          detail: 'SyntaxError: Unexpected token ;',
          durationMs: 10,
        },
      ],
    });

    const dummyDiagnostic: SelfHealingDiagnostic = {
      previewId: 'syntax-fail-preview',
      incidentId: 'incident-syntax-test',
      triggeredAt: new Date().toISOString(),
      reason: 'Runtime error',
      rolledBack: true,
      errors: ['Runtime error'],
    };

    const success = await coordinator.handleCanaryFailure({
      previewId: 'syntax-fail-preview',
      reason: 'Runtime error',
      diagnostic: dummyDiagnostic,
    });

    expect(success).toBe(false);
    // File on disk remained untouched
    expect(fs.readFileSync(targetFile, 'utf8')).toBe(initialContent);
  });

  it('autonomously heals failed UI extensions and updates registry', async () => {
    const uiRegistry = UiExtensionRegistry.getInstance();
    const brokenCode = 'export default function Widget() { return <div>Broken; }';
    const healedCode = 'export default function Widget() { return <div>Healed</div>; }';
    const extId = `test-heal-widget-${Date.now()}`;

    uiRegistry.register({
      id: extId,
      slot: 'desktop.sidebar',
      title: 'Healing Test Widget',
      componentCode: brokenCode,
      enabled: true,
    });

    let autoHealStarted = false;
    let autoHealSucceeded = false;

    const unsubStarted = lifecycleBus.subscribe('selfmod:auto_heal_started', (event) => {
      if (event.incidentId === `ui-heal:${extId}`) {
        autoHealStarted = true;
      }
    });

    const unsubSucceeded = lifecycleBus.subscribe('selfmod:auto_heal_succeeded', (event) => {
      if (event.incidentId === `ui-heal:${extId}`) {
        autoHealSucceeded = true;
      }
    });

    const synthesizer: CognitiveSelfHealingSynthesizer = async (diagnostic, context) => {
      expect(diagnostic.previewId).toBe(extId);
      expect(context.attempt).toBe(1);
      return {
        changes: [
          {
            relativePath: `src/ui-extensions/${extId}.tsx`,
            content: healedCode,
          },
        ],
        explanation: 'Fixed JSX closing tag',
      };
    };

    const coordinator = new AutonomousSelfHealingCoordinator({
      maxHealAttempts: 2,
      lifecycleBus,
      synthesizer,
      autoStart: true,
    });

    // Directly invoke handleUiExtensionFailure
    const healed = await coordinator.handleUiExtensionFailure({
      id: extId,
      slot: 'desktop.sidebar',
      error: 'SyntaxError: Unexpected token ;',
    });

    expect(healed).toBe(true);
    expect(autoHealStarted).toBe(true);
    expect(autoHealSucceeded).toBe(true);

    const updatedExt = uiRegistry.get(extId);
    expect(updatedExt?.componentCode).toBe(healedCode);

    coordinator.stopListening();
    unsubStarted();
    unsubSucceeded();
    uiRegistry.unregister(extId);
  });
});
