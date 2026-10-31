import { PrismPromptGenerator } from '../../../../src/infrastructure/canvas/templates/PrismPromptGenerator.js';
import { PrismTemplateRepository } from '../../../../src/infrastructure/canvas/templates/PrismTemplateRepository.js';

describe('Marco 1: PrismPromptGenerator', () => {
  let repository: PrismTemplateRepository;

  beforeEach(() => {
    repository = new PrismTemplateRepository();
  });

  it('generates guidance with all registered templates and signatures', () => {
    const prompt = PrismPromptGenerator.generatePrompt(repository);

    expect(prompt).toContain('Preferred Path: Native Macro-Templates');
    expect(prompt).toContain('metric-card');
    expect(prompt).toContain('chart-view');
    expect(prompt).toContain('data-table');
    expect(prompt).toContain('interactive-form');
    expect(prompt).toContain('timeline-view');
    expect(prompt).toContain('map-view');
    expect(prompt).toContain('card');
    expect(prompt).toContain('Universal Arbitrary HTML/CSS/JS (Total Freedom)');
  });

  it('supports omitting examples when requested', () => {
    const promptWithoutExamples = PrismPromptGenerator.generatePrompt(repository, {
      includeExamples: false,
    });

    expect(promptWithoutExamples).not.toContain('Macro-Template Quick Examples:');
    expect(promptWithoutExamples).toContain('Available Native Templates:');
  });

  it('appends custom guidance instructions seamlessly', () => {
    const prompt = PrismPromptGenerator.generatePrompt(repository, {
      customGuidance: 'CRITICAL: Always use dark theme styling by default.',
    });

    expect(prompt).toContain('CRITICAL: Always use dark theme styling by default.');
  });
});
