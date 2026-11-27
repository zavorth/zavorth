import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  FirstMessageIdentityOnboardingService,
  extractUserFacingText,
} from '../../../../src/domain/workspace/onboarding/FirstMessageIdentityOnboardingService.js';
import { FirstRunPersonalizationService } from '../../../../src/application/services/FirstRunPersonalizationService.js';

function createPendingWorkspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-first-msg-id-'));
  // Empty identity name + empty user fields + bootstrap => pending personalization
  fs.writeFileSync(
    path.join(root, 'IDENTITY.md'),
    `# IDENTITY.md\n\n## Core identity\n\n- **Primary name:**\n- **Short name:**\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'USER.md'),
    `# USER.md\n\n## Identity\n\n- **Name:**\n- **What to call them:**\n- **Primary language:**\n\n## Communication defaults\n\n- **Preferred tone from the agent:**\n- **Default response density:**\n\n## Collaboration style\n\n- **Initiative level:**\n- **Candor level:**\n- **External action posture:**\n`,
    'utf8',
  );
  fs.writeFileSync(path.join(root, 'BOOTSTRAP.md'), '# BOOTSTRAP\n\nFirst-run ritual pending.\n', 'utf8');
  fs.writeFileSync(path.join(root, 'SOUL.md'), '# SOUL.md\n\n## Baseline character\n\nCalm.\n', 'utf8');
  return root;
}

describe('FirstMessageIdentityOnboardingService', () => {
  test('extractUserFacingText prefers CURRENT USER MESSAGE marker', () => {
    const wrapped =
      'context bundle...\n\nCURRENT USER MESSAGE:\nHello there';
    expect(extractUserFacingText(wrapped)).toBe('Hello there');
  });

  test('runs multi-step identity ritual then clears pending', () => {
    const root = createPendingWorkspace();
    const personalization = new FirstRunPersonalizationService({ projectRoot: root });
    expect(personalization.getStatus().pending).toBe(true);

    const service = new FirstMessageIdentityOnboardingService({
      projectRoot: root,
      personalization,
      stateDir: path.join(root, '.zavorth', 'onboarding', 'first-message-identity'),
    });
    const scopeKey = service.resolveScopeKey({ surface: 'telegram', userId: 'u1', chatId: 'c1' });

    const intro = service.handleTurn({ scopeKey, message: 'hi', surface: 'telegram' });
    expect(intro.handled).toBe(true);
    expect(intro.finished).toBe(false);
    expect(intro.reply).toMatch(/call me|agent name|Zavorth/i);

    const agent = service.handleTurn({ scopeKey, message: 'Nova', surface: 'telegram' });
    expect(agent.handled).toBe(true);
    expect(agent.reply).toMatch(/Nova/);
    expect(agent.reply).toMatch(/call you/i);

    const user = service.handleTurn({ scopeKey, message: 'Alex', surface: 'telegram' });
    expect(user.handled).toBe(true);
    expect(user.reply).toMatch(/Alex/);
    expect(user.reply).toMatch(/Casual|Professional|Friendly|Technical/i);

    const done = service.handleTurn({ scopeKey, message: '', surface: 'telegram' });
    expect(done.handled).toBe(true);
    expect(done.finished).toBe(true);
    expect(done.reply).toMatch(/Identity set/i);
    expect(done.reply).toMatch(/Nova/);
    expect(done.reply).toMatch(/Alex/);
    expect(done.reply).toMatch(/professional/i);

    const userContent = fs.readFileSync(path.join(root, 'USER.md'), 'utf8');
    const soulContent = fs.readFileSync(path.join(root, 'SOUL.md'), 'utf8');
    expect(userContent).toContain('- **UI language:** en');
    expect(userContent).not.toContain('Primary language');
    expect(userContent).not.toContain('Preferred tone from the agent');
    expect(soulContent).toContain('- **Preferred tone:** professional');
    expect(soulContent).not.toContain('friendly');

    expect(personalization.getStatus().pending).toBe(false);
    expect(fs.existsSync(path.join(root, 'BOOTSTRAP.md'))).toBe(false);

    const after = service.handleTurn({ scopeKey, message: 'what time is it?', surface: 'telegram' });
    expect(after.handled).toBe(false);
  });

  test('runs offline multilingual onboarding in Portuguese when detected', () => {
    const root = createPendingWorkspace();
    const personalization = new FirstRunPersonalizationService({ projectRoot: root });
    expect(personalization.getStatus().pending).toBe(true);

    const service = new FirstMessageIdentityOnboardingService({
      projectRoot: root,
      personalization,
      stateDir: path.join(root, '.zavorth', 'onboarding', 'first-message-identity'),
      locale: 'pt',
    });
    const scopeKey = service.resolveScopeKey({ surface: 'cli', userId: 'u2' });

    const intro = service.handleTurn({ scopeKey, message: 'olá', surface: 'cli' });
    expect(intro.handled).toBe(true);
    expect(intro.reply).toContain('Bem-vindo ao Zavorth!');
    expect(intro.reply).toContain('nome do seu agente');

    const agent = service.handleTurn({ scopeKey, message: 'Atlas', surface: 'cli' });
    expect(agent.handled).toBe(true);
    expect(agent.reply).toContain('Ótimo, eu me chamarei Atlas.');
    expect(agent.reply).toContain('Como devo chamar você?');

    const user = service.handleTurn({ scopeKey, message: 'Ermeson', surface: 'cli' });
    expect(user.handled).toBe(true);
    expect(user.reply).toContain('Prazer em conhecer você, Ermeson.');
    expect(user.reply).toContain('Qual tom devo usar por padrão?');
    expect(user.reply).toContain('1. Casual');
    expect(user.reply).toContain('4. Técnico');

    const done = service.handleTurn({ scopeKey, message: '4', surface: 'cli' });
    expect(done.handled).toBe(true);
    expect(done.finished).toBe(true);
    expect(done.reply).toContain('Identidade definida!');
    expect(done.reply).toContain('Eu sou Atlas, chamando você de Ermeson com tom técnico.');

    expect(personalization.getStatus().pending).toBe(false);
    expect(fs.existsSync(path.join(root, 'BOOTSTRAP.md'))).toBe(false);

    const userContent = fs.readFileSync(path.join(root, 'USER.md'), 'utf8');
    expect(userContent).toContain('- **UI language:** pt');
    expect(userContent).not.toContain('Primary language');
    expect(userContent).not.toContain('Preferred tone from the agent');
  });

  test('does not intercept when personalization already complete', () => {
    const root = createPendingWorkspace();
    const personalization = new FirstRunPersonalizationService({ projectRoot: root });
    personalization.applyAnswers(
      {
        agentName: 'Z',
        userName: 'U',
        preferredAddress: 'U',
        preferredTone: 'friendly',
      },
      { completeBootstrap: true },
    );
    expect(personalization.getStatus().pending).toBe(false);

    const service = new FirstMessageIdentityOnboardingService({
      projectRoot: root,
      personalization,
      stateDir: path.join(root, '.zavorth', 'onboarding', 'first-message-identity'),
    });
    const scopeKey = service.resolveScopeKey({ surface: 'cli', userId: 'u1' });
    const result = service.handleTurn({ scopeKey, message: 'hello', surface: 'cli' });
    expect(result.handled).toBe(false);
  });
});
