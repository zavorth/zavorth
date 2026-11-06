import { describe, expect, it, beforeEach, afterEach, beforeAll } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { SparkRegistryService } from '../../../src/domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import { SparkCommandDescriptor, defaultSparkCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/SparkCommandDescriptor.js';
import { UnifiedSlashCommandHandler } from '../../../src/presentation/cli/commands/UnifiedSlashCommandHandler.js';
import { globalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import { initializeBuiltinCommands } from '../../../src/domain/execution/infrastructure/commands/index.js';
import type { CliWriter, ZavorthCliRuntime, ZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliContract.js';
import { registerCrmServices, resolveContainerRuntimeManager } from '../../../src/bootstrap/sparkComposition.js';

describe('Marco 3: Chat-First Slash Commands & @mention Routing', () => {
  let tempDir: string;
  let registry: SparkRegistryService;
  let descriptor: SparkCommandDescriptor;

  beforeAll(() => {
    // Register CRM services so SparkExecutor can resolve ContainerRuntimeManager
    registerCrmServices();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparks-slash-test-'));
    registry = new SparkRegistryService({ storageRoot: tempDir });
    descriptor = new SparkCommandDescriptor({ storageRoot: tempDir });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Degrade gracefully
    }
  });

  describe('SparkCommandDescriptor execution', () => {
    it('executes list action (/sparks) returning seeded sparks', async () => {
      const result = await descriptor.execute({ action: 'list' });
      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('Zavorth Sparks');
      expect(result.formattedOutput).toContain('architect');
      expect(result.formattedOutput).toContain('coder');
    });

    it('executes info action for a specific spark', async () => {
      const result = await descriptor.execute({ action: 'info', id: 'architect' });
      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('System Architect');
      expect(result.formattedOutput).toContain('SOUL.md Preview');
    });

    it('executes create action (/spark create tester QA)', async () => {
      const result = await descriptor.execute({
        action: 'create',
        name: 'tester',
        role: 'Automated QA Specialist',
      });
      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('created successfully');

      const spark = descriptor.getRegistry().getSpark('tester');
      expect(spark).not.toBeNull();
      expect(spark?.role).toBe('Automated QA Specialist');
    });

    it('executes toggle action to switch swarm participation', async () => {
      const initial = descriptor.getRegistry().getSpark('coder');
      expect(initial?.swarmEnabled).toBe(true);

      const toggled = await descriptor.execute({ action: 'toggle', id: 'coder' });
      expect(toggled.success).toBe(true);
      expect(toggled.formattedOutput).toContain('DISABLED');

      const after = descriptor.getRegistry().getSpark('coder');
      expect(after?.swarmEnabled).toBe(false);
    });

    it('executes run action targeting a spark with a task', async () => {
      const result = await descriptor.execute({
        action: 'run',
        id: 'coder',
        prompt: 'refactor database layer',
      });
      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('Target: Lead Coder');
      expect(result.formattedOutput).toContain('refactor database layer');
    });

    it('supports positional shorthand args like ["coder", "fix", "bug"]', async () => {
      const result = await descriptor.execute({
        _: ['coder', 'fix', 'bug'],
      });
      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('Target: Lead Coder');
      expect(result.formattedOutput).toContain('fix bug');
    });
  });

  describe('SparkRegistryService mention resolution', () => {
    it('resolves valid @spark mentions', () => {
      const mention = registry.resolveMention('@architect Design the microservices layer');
      expect(mention).not.toBeNull();
      expect(mention?.spark.id).toBe('architect');
      expect(mention?.strippedPrompt).toBe('Design the microservices layer');
    });

    it('handles colons in mentions gracefully (@coder: fix tests)', () => {
      const mention = registry.resolveMention('@coder: fix tests');
      expect(mention).not.toBeNull();
      expect(mention?.spark.id).toBe('coder');
      expect(mention?.strippedPrompt).toBe('fix tests');
    });

    it('returns null for non-existent spark mentions', () => {
      const mention = registry.resolveMention('@nonexistent do something');
      expect(mention).toBeNull();
    });
  });

  describe('UnifiedSlashCommandHandler integration', () => {
    beforeAll(() => {
      // The CLI slash handler resolves non-static aliases through the global
      // universal command registry (globalCommandRegistry.hasAlias), so the
      // spark descriptor must be registered there for /spark and /sparks to
      // be recognized. Registering the same singleton instance is idempotent.
      globalCommandRegistry.register(defaultSparkCommandDescriptor);
    });

    it('recognizes /spark and /sparks commands', () => {
      expect(UnifiedSlashCommandHandler.isSlashCommand('/sparks')).toBe(true);
      expect(UnifiedSlashCommandHandler.isSlashCommand('/spark')).toBe(true);
      expect(UnifiedSlashCommandHandler.isSlashCommand('/bot')).toBe(true);
    });

    // U2 TODO (sparks lane): the handler's @spark mention fast-path was removed
    // by the i2 seam consolidation (commit b2bcaaed6); mention routing now
    // happens in the chat layer before the CLI slash fast-path. When U2
    // re-integrates chat-first mentions into the handler, restore the
    // toBe(true) expectation.
    it('leaves @spark mentions outside the CLI slash fast-path', () => {
      initializeBuiltinCommands();
      expect(UnifiedSlashCommandHandler.isSlashCommand('@architect What is the plan?')).toBe(false);
    });

    it('handles /sparks execution directly through CLI fast-path', async () => {
      initializeBuiltinCommands();
      const outputLines: string[] = [];
      const mockWriter: CliWriter = {
        line: (text: string) => outputLines.push(text),
        error: (text: string) => outputLines.push(`ERROR: ${text}`),
        write: (text: string) => outputLines.push(text),
      };
      const mockRuntime: ZavorthCliRuntime = {};
      const mockFlags: ZavorthCliFlags = {};

      const result = await UnifiedSlashCommandHandler.handle(
        '/sparks',
        mockRuntime,
        mockFlags,
        mockWriter,
      );

      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
      expect(outputLines.join('\n')).toContain('Zavorth Sparks');
    });

    // U2 TODO (sparks lane): the handler no longer dispatches @spark mentions
    // (the @-mention fast-path was removed in commit b2bcaaed6); mention
    // routing is owned by the chat layer. Restore the dispatch expectations
    // when U2 re-integrates chat-first mentions into the handler.
    it('does not claim @coder mention execution in the CLI slash fast-path', async () => {
      initializeBuiltinCommands();
      const outputLines: string[] = [];
      const mockWriter: CliWriter = {
        line: (text: string) => outputLines.push(text),
        error: (text: string) => outputLines.push(`ERROR: ${text}`),
        write: (text: string) => outputLines.push(text),
      };
      const mockRuntime: ZavorthCliRuntime = {};
      const mockFlags: ZavorthCliFlags = {};

      const result = await UnifiedSlashCommandHandler.handle(
        '@coder implement Marco 3 unit tests',
        mockRuntime,
        mockFlags,
        mockWriter,
      );

      expect(result).toBeNull();
      expect(outputLines.join('\n')).not.toContain('Target: Lead Coder');
    });
  });
});
