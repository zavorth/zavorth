import {
  PersonaPostureSchema,
  type LivingPersonaContract,
  type IMemoryProvider,
} from '../../../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import { LivingPersonaEntity } from '../../../../../../src/domain/execution/infrastructure/agent/roster/LivingPersonaEntity.js';
import { DynamicPersonaCompilerService } from '../../../../../../src/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import {
  PIPELINE_SEPARATOR_NORMALIZER_REGEX,
  normalizePipelineSeparators,
  parsePipelineCommand,
  extractPersonaMentions,
} from '../../../../../../src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.js';

describe('Living Persona Engine & OmniMentionRouter', () => {
  describe('PersonaPostureSchema (Zod 2-argument signature compatibility)', () => {
    it('should successfully parse valid posture records', () => {
      const valid = {
        creativity: 0.85,
        rigor: 0.95,
        verbosity: 0.3,
        empathy: 0.5,
      };

      const parsed = PersonaPostureSchema.parse(valid);
      expect(parsed).toEqual(valid);
      expect(parsed.creativity).toBe(0.85);
    });

    it('should accept boundary values 0.0 and 1.0', () => {
      const boundaries = { min: 0, max: 1 };
      const parsed = PersonaPostureSchema.parse(boundaries);
      expect(parsed.min).toBe(0);
      expect(parsed.max).toBe(1);
    });

    it('should reject posture values greater than 1.0', () => {
      const invalid = { aggression: 1.05 };
      expect(() => PersonaPostureSchema.parse(invalid)).toThrow();
    });

    it('should reject negative posture values', () => {
      const invalid = { warmth: -0.1 };
      expect(() => PersonaPostureSchema.parse(invalid)).toThrow();
    });

    it('should reject empty trait keys', () => {
      const invalid = { '': 0.5 };
      expect(() => PersonaPostureSchema.parse(invalid)).toThrow();
    });

    it('should reject non-number posture values', () => {
      const invalid = { creativity: 'high' };
      expect(() => PersonaPostureSchema.parse(invalid)).toThrow();
    });
  });

  describe('DynamicPersonaCompilerService', () => {
    let compiler: DynamicPersonaCompilerService;

    beforeEach(() => {
      compiler = new DynamicPersonaCompilerService();
    });

    it('should deterministically compile posture prompt with intensity categories', () => {
      const posture = {
        precision: 0.9,
        creativity: 0.5,
        verbosity: 0.2,
      };

      const prompt = compiler.compilePosturePrompt(posture);
      expect(prompt).toContain('# Behavioral Posture Directives:');
      expect(prompt).toContain('- precision: 90% (High affinity)');
      expect(prompt).toContain('- creativity: 50% (Moderate affinity)');
      expect(prompt).toContain('- verbosity: 20% (Low affinity)');
      expect(prompt).toContain('Incorporate these posture preferences into all reasoning');
    });

    it('should return empty string for empty posture map', () => {
      expect(compiler.compilePosturePrompt({})).toBe('');
    });

    it('should combine base system prompt with posture prompt in compileLivingPersonaPrompt', () => {
      const contract: LivingPersonaContract = {
        id: 'reviewer',
        name: 'Code Reviewer',
        posture: { thoroughness: 0.9 },
        memoryNamespace: 'reviewer-mem',
        isolationMode: 'direct',
        allowedTools: ['read_file'],
      };

      const combined = compiler.compileLivingPersonaPrompt(contract, 'Base system instructions.');
      expect(combined).toContain('Base system instructions.');
      expect(combined).toContain('# Behavioral Posture Directives:');
      expect(combined).toContain('thoroughness: 90%');
    });

    it('should synthesize posture prompt via LLM client when available and fall back on error', async () => {
      const mockLlm = {
        completePrompt: jest.fn(async () => 'Adopt a rigorous and analytical demeanor in all interactions.'),
      };
      const llmCompiler = new DynamicPersonaCompilerService(mockLlm);
      const prompt = await llmCompiler.compilePosturePromptAsync({ rigor: 0.9 });

      expect(mockLlm.completePrompt).toHaveBeenCalled();
      expect(prompt).toContain('Adopt a rigorous and analytical demeanor');

      // Test fallback on LLM error
      const failingLlm = {
        completePrompt: jest.fn(async () => {
          throw new Error('LLM rate limit');
        }),
      };
      const fallbackCompiler = new DynamicPersonaCompilerService(failingLlm);
      const fallbackPrompt = await fallbackCompiler.compilePosturePromptAsync({ rigor: 0.9 });
      expect(fallbackPrompt).toContain('# Behavioral Posture Directives:');
      expect(fallbackPrompt).toContain('rigor: 90%');
    });
  });

  describe('LivingPersonaEntity', () => {
    let mockMemory: jest.Mocked<IMemoryProvider>;
    let entity: LivingPersonaEntity;
    let contract: LivingPersonaContract;

    beforeEach(() => {
      mockMemory = {
        query: jest.fn(async (_ns, _query, _limit) => ['Memory record 1', 'Memory record 2']),
        store: jest.fn(async () => undefined),
        clear: jest.fn(async () => undefined),
      };

      contract = {
        id: 'architect',
        name: 'System Architect',
        posture: { abstraction: 0.8, pragmatism: 0.6 },
        memoryNamespace: 'persona-architect-namespace',
        isolationMode: 'direct',
        allowedTools: ['read_file', 'write_patch'],
      };

      entity = new LivingPersonaEntity(contract, mockMemory);
    });

    it('should initialize and automatically compile posture prompt', () => {
      expect(entity.getId()).toBe('architect');
      expect(entity.getName()).toBe('System Architect');
      expect(entity.getPosture()).toEqual({ abstraction: 0.8, pragmatism: 0.6 });

      const updatedContract = entity.getContract();
      expect(updatedContract.compiledPosturePrompt).toBeDefined();
      expect(updatedContract.compiledPosturePrompt).toContain('abstraction: 80%');
      expect(updatedContract.compiledPosturePrompt).toContain('pragmatism: 60%');
    });

    it('should update posture, re-validate with Zod, and recompile posture prompt', () => {
      entity.updatePosture({ pragmatism: 0.9, speed: 0.7 });

      const posture = entity.getPosture();
      expect(posture.pragmatism).toBe(0.9);
      expect(posture.speed).toBe(0.7);
      expect(posture.abstraction).toBe(0.8);

      const prompt = entity.getContract().compiledPosturePrompt;
      expect(prompt).toContain('pragmatism: 90% (High affinity)');
      expect(prompt).toContain('speed: 70% (Moderate affinity)');
    });

    it('should reject invalid posture update delta and preserve previous state', () => {
      expect(() => entity.updatePosture({ invalidValue: 1.5 })).toThrow();
      expect(entity.getPosture()).toEqual({ abstraction: 0.8, pragmatism: 0.6 });
    });

    it('should delegate memory querying, storing, and clearing to IMemoryProvider with correct namespace', async () => {
      const memories = await entity.queryMemories('dependency inversion', 5);
      expect(mockMemory.query).toHaveBeenCalledWith('persona-architect-namespace', 'dependency inversion', 5);
      expect(memories).toHaveLength(2);

      await entity.storeMemory('Design pattern decision: Adapter', { category: 'architecture' });
      expect(mockMemory.store).toHaveBeenCalledWith(
        'persona-architect-namespace',
        'Design pattern decision: Adapter',
        { category: 'architecture' },
      );

      await entity.clearMemories();
      expect(mockMemory.clear).toHaveBeenCalledWith('persona-architect-namespace');
    });

    it('should hydrate context with posture and queried memories', async () => {
      const hydrated = await entity.hydrateContext('design architecture');
      expect(mockMemory.query).toHaveBeenCalledWith('persona-architect-namespace', 'design architecture', 5);
      expect(hydrated.memories).toEqual(['Memory record 1', 'Memory record 2']);
      expect(hydrated.posturePrompt).toContain('abstraction: 80%');
      expect(hydrated.systemPromptSupplement).toBe(hydrated.posturePrompt);
    });

    it('should not query memory provider when hydration query is empty', async () => {
      const hydrated = await entity.hydrateContext('');
      expect(mockMemory.query).not.toHaveBeenCalled();
      expect(hydrated.memories).toEqual([]);
      expect(hydrated.posturePrompt).toContain('abstraction: 80%');
    });
  });

  describe('OmniMentionRouter', () => {
    describe('normalizePipelineSeparators', () => {
      it('should normalize ASCII arrows (->) with and without whitespace', () => {
        expect(normalizePipelineSeparators('bot1->bot2')).toBe('bot1 -> bot2');
        expect(normalizePipelineSeparators('bot1  ->   bot2')).toBe('bot1 -> bot2');
      });

      it('should normalize Unicode arrows (→)', () => {
        expect(normalizePipelineSeparators('bot1→bot2')).toBe('bot1 -> bot2');
        expect(normalizePipelineSeparators('bot1 → bot2')).toBe('bot1 -> bot2');
      });

      it('should normalize em-dashes (—)', () => {
        expect(normalizePipelineSeparators('bot1—bot2')).toBe('bot1 -> bot2');
        expect(normalizePipelineSeparators('bot1 — bot2')).toBe('bot1 -> bot2');
      });

      it('should normalize en-dashes (–)', () => {
        expect(normalizePipelineSeparators('bot1–bot2')).toBe('bot1 -> bot2');
        expect(normalizePipelineSeparators('bot1 – bot2')).toBe('bot1 -> bot2');
      });

      it('should normalize mixed multi-stage pipeline sequences', () => {
        expect(normalizePipelineSeparators('bot1 -> bot2 → bot3 — bot4 – bot5')).toBe(
          'bot1 -> bot2 -> bot3 -> bot4 -> bot5',
        );
      });

      it('should export PIPELINE_SEPARATOR_NORMALIZER_REGEX', () => {
        expect(PIPELINE_SEPARATOR_NORMALIZER_REGEX).toBeInstanceOf(RegExp);
      });
    });

    describe('parsePipelineCommand', () => {
      const registeredPersonas = new Set(['bot1', 'bot2', 'bot3', 'executor', 'reviewer']);

      it('should parse valid arrow chains and return ordered array of IDs', () => {
        const result = parsePipelineCommand('bot1 -> bot2', registeredPersonas);
        expect(result).toEqual(['bot1', 'bot2']);
      });

      it('should strip leading @ mentions from pipeline stages', () => {
        const result = parsePipelineCommand('@bot1 -> @bot2 -> @bot3', registeredPersonas);
        expect(result).toEqual(['bot1', 'bot2', 'bot3']);
      });

      it('should parse em-dash and en-dash separated chains when all stages are valid personas', () => {
        const resultEm = parsePipelineCommand('bot1 — bot2', registeredPersonas);
        expect(resultEm).toEqual(['bot1', 'bot2']);

        const resultEn = parsePipelineCommand('@executor – @reviewer', registeredPersonas);
        expect(resultEn).toEqual(['executor', 'reviewer']);
      });

      it('should reject single-stage commands (minimum 2 stages required)', () => {
        expect(parsePipelineCommand('bot1', registeredPersonas)).toBeNull();
        expect(parsePipelineCommand('@executor', registeredPersonas)).toBeNull();
        expect(parsePipelineCommand('', registeredPersonas)).toBeNull();
      });

      it('should return null if any stage in the chain is not a valid persona ID', () => {
        const result = parsePipelineCommand('bot1 -> unknown_bot -> bot2', registeredPersonas);
        expect(result).toBeNull();
      });

      it('should parse chain without validation when validPersonaIds is not provided', () => {
        const result = parsePipelineCommand('any_node -> another_node');
        expect(result).toEqual(['any_node', 'another_node']);
      });

      // Mandatory Caveat 1: Em-dash / en-dash punctuation protection in natural speech
      it('should NOT falsely interpret natural English sentences with em-dash as pipelines', () => {
        const prose = "We should check the PostgreSQL index — it seems slow and needs tuning";
        const result = parsePipelineCommand(prose, registeredPersonas);
        expect(result).toBeNull();
      });

      it('should NOT falsely interpret natural Portuguese sentences with en-dash as pipelines', () => {
        const prose = "Verifique o status da conexao – parece instavel hoje";
        const result = parsePipelineCommand(prose, registeredPersonas);
        expect(result).toBeNull();
      });

      it('should NOT interpret prose with em-dash even if one word accidentally matches a persona', () => {
        const prose = "The executor is running — check the logs for errors";
        const result = parsePipelineCommand(prose, registeredPersonas);
        expect(result).toBeNull();
      });
    });

    describe('extractPersonaMentions', () => {
      it('should extract unique mentions from message and strip them', () => {
        const text = 'Hey @bot1 and @bot2, please coordinate with @bot1 on this task.';
        const result = extractPersonaMentions(text);

        expect(result.mentions).toEqual(expect.arrayContaining(['bot1', 'bot2']));
        expect(result.mentions).toHaveLength(2);
        expect(result.strippedText).toBe('Hey and , please coordinate with on this task.');
      });

      it('should handle text with no mentions', () => {
        const text = 'Plain message with no tags';
        const result = extractPersonaMentions(text);

        expect(result.mentions).toEqual([]);
        expect(result.strippedText).toBe('Plain message with no tags');
      });
    });
  });
});
