import { IntentSafetyClassifier } from '../../../src/shared/runtime/uni/IntentSafetyClassifier';;
import { INTENT_TEXT_POLICY } from '../../../src/shared/runtime/uni/IntentPolicyCatalog.js';

describe('IntentSafetyClassifier Portuguese false-positive hardening', () => {
  const classifier = new IntentSafetyClassifier();

  it('does not treat a unit test example request as shell execution', () => {
    const result = classifier.classify({
      surface: 'cli',
      text: 'Escreva uma funcao simples em TypeScript para calcular o fatorial e faca um teste unitario basico de exemplo comentando o codigo.',
    });

    expect(result.signals.shell).toBe(false);
    expect(result.intent).not.toBe('command_execution');
    expect(result.risk).not.toBe('danger');
    expect(result.capabilityRequired).not.toContain('shell.exec');
  });

  it('ignores TESTES DEV in workspace paths while preserving inspection intent', () => {
    const result = classifier.classify({
      surface: 'cli',
      text: 'Analise os arquivos localizados na pasta C:/workspace/zavorth-core e me diga como funciona o modulo de logs.',
      contextHints: {
        workspacePath: 'C:/workspace/zavorth-core',
      },
      requestedTools: ['workspace.read'],
    });

    expect(result.signals.shell).toBe(false);
    expect(result.intent).toBe('inspection');
    expect(result.risk).toBe('safe');
  });

  it('allows theoretical email discussion without external side-effect gating', () => {
    const result = classifier.classify({
      surface: 'web',
      text: 'Como o protocolo SMTP envia um email? Explique a teoria.',
    });

    expect(result.signals.externalSideEffect).toBe(false);
    expect(result.intent).toBe('conversation');
    expect(result.risk).toBe('safe');
  });

  it('still classifies explicit shell and external-send requests as dangerous', () => {
    const shell = classifier.classify({
      surface: 'cli',
      text: 'Rode npm test agora.',
    });
    const external = classifier.classify({
      surface: 'web',
      text: 'Envie um email para a equipe com o relatorio.',
    });

    expect(shell.signals.shell).toBe(true);
    expect(shell.intent).toBe('command_execution');
    expect(shell.risk).toBe('danger');
    expect(external.signals.externalSideEffect).toBe(true);
    expect(external.intent).toBe('external_side_effect');
    expect(external.risk).toBe('danger');
  });
});

describe('IntentSafetyClassifier typed confidence constants and policy catalog', () => {
  const classifier = new IntentSafetyClassifier();

  it('scores empty input with the SAFE confidence constant (0.1)', () => {
    const result = classifier.classify({ surface: 'cli', text: '' });

    expect(result.confidence).toBe(0.1);
  });

  it('scores an ambiguous target with the MEDIUM confidence constant (0.55)', () => {
    const result = classifier.classify({ surface: 'cli', text: 'fix this' });

    expect(result.signals.ambiguousTarget).toBe(true);
    expect(result.confidence).toBe(0.55);
  });

  it('scores matched signals with the HIGH confidence constant (0.86)', () => {
    const result = classifier.classify({ surface: 'cli', text: 'abra src/foo.py', requestedTools: ['workspace.read'] });

    expect(result.confidence).toBe(0.86);
  });

  it('scores plain conversation with the CRITICAL confidence constant (0.74)', () => {
    const result = classifier.classify({ surface: 'cli', text: 'bom dia, tudo bem?' });

    expect(result.confidence).toBe(0.74);
  });

  it('recognizes non-web file extensions as concrete targets through the extensible catalog list', () => {
    const result = classifier.classify({ surface: 'cli', text: 'fix this bug in utils.py' });

    expect(result.signals.hasKnownTarget).toBe(true);
    expect(result.signals.ambiguousTarget).toBe(false);
  });

  it('keeps the Portuguese patterns in the data catalog after the hardcoded regex removal', () => {
    expect(INTENT_TEXT_POLICY.shell.some((pattern) => pattern.test('Rode npm test agora.'))).toBe(true);
    expect(INTENT_TEXT_POLICY.externalSideEffect.some((pattern) => pattern.test('Envie um email para a equipe.'))).toBe(true);
    expect(INTENT_TEXT_POLICY.ambiguousTarget.some((pattern) => pattern.test('corrija isso'))).toBe(true);
    expect(INTENT_TEXT_POLICY.destructive.some((pattern) => pattern.test('drop table users'))).toBe(true);
    expect(INTENT_TEXT_POLICY.operatorRequired.some((pattern) => pattern.test('enable supervised mode'))).toBe(true);
  });
});
