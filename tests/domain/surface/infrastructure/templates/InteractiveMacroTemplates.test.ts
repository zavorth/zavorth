import { InteractiveMacroTemplates } from '../../../../../src/domain/surface/infrastructure/templates/InteractiveMacroTemplates.js';
import { PRISM_CHANNELS } from '../../../../../src/contracts/surface/PrismBridgeContract.js';

describe('InteractiveMacroTemplates (Unit Tests)', () => {
  test('renders quiz macro with data attributes and hidden intent dispatch', () => {
    const rendered = InteractiveMacroTemplates.renderQuiz({
      token: 'quiz-token-123',
      question: 'What is the speed of light?',
      options: [
        { id: 'opt-a', label: '300,000 km/s', isCorrect: true },
        { id: 'opt-b', label: '150,000 km/s', isCorrect: false },
      ],
    });

    expect(rendered.html).toContain('What is the speed of light?');
    expect(rendered.html).toContain('data-opt-id="opt-a"');
    expect(rendered.html).toContain('data-correct="true"');
    expect(rendered.script).toContain(PRISM_CHANNELS.STATE_SYNC);
    expect(rendered.script).toContain(PRISM_CHANNELS.INTENT);
    expect(rendered.script).toContain("displayKind: 'hidden'");
  });

  test('renders simulator macro with inputs and recalculate action', () => {
    const rendered = InteractiveMacroTemplates.renderSimulator({
      token: 'sim-token-456',
      title: 'Orbital Decay Simulator',
      variables: [
        { name: 'altitude', defaultVal: 400, unit: 'km' },
        { name: 'dragCoeff', defaultVal: 2.2 },
      ],
      formulaDescription: 'Computes orbital lifespan given atmospheric density.',
    });

    expect(rendered.html).toContain('Orbital Decay Simulator');
    expect(rendered.html).toContain('data-var="altitude"');
    expect(rendered.html).toContain('value="400"');
    expect(rendered.script).toContain('/simulate');
    expect(rendered.script).toContain("displayKind: 'hidden'");
  });

  test('renders slider macro with range input and dynamic value updates', () => {
    const rendered = InteractiveMacroTemplates.renderSlider({
      token: 'slider-token-789',
      label: 'Confidence Threshold',
      min: 0,
      max: 100,
      step: 5,
      initialValue: 80,
      unit: '%',
    });

    expect(rendered.html).toContain('Confidence Threshold');
    expect(rendered.html).toContain('min="0" max="100" step="5" value="80"');
    expect(rendered.script).toContain(PRISM_CHANNELS.STATE_SYNC);
  });

  test('renders interactive form macro with validated fields', () => {
    const rendered = InteractiveMacroTemplates.renderInteractiveForm({
      token: 'form-token-999',
      title: 'Deployment Parameters',
      fields: [
        { name: 'clusterName', label: 'Cluster Name', type: 'text' },
        { name: 'replicas', label: 'Replicas', type: 'number' },
      ],
      submitLabel: 'Deploy Cluster',
    });

    expect(rendered.html).toContain('Deployment Parameters');
    expect(rendered.html).toContain('name="clusterName"');
    expect(rendered.html).toContain('Deploy Cluster');
    expect(rendered.script).toContain('/form-submit');
    expect(rendered.script).toContain("displayKind: 'hidden'");
  });
});
