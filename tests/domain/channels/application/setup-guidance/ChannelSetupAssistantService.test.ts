import fs from 'fs';
import os from 'os';
import path from 'path';
import { ChannelInstallScaffoldService } from '../../../../../src/domain/channels/infrastructure/channel-core/ChannelInstallScaffoldService.js';
import { ChannelSetupAssistantService } from '../../../../../src/domain/channels/application/setup-guidance/ChannelSetupAssistantService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ChannelSetupAssistantService', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  function createService(envText = '') {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-channel-assistant-'));
    tempDirs.push(root);
    const envFilePath = path.join(root, '.env');
    fs.writeFileSync(envFilePath, envText);
    const installService = new ChannelInstallScaffoldService({
      envFilePath,
      projectRoot: root,
      localBaseUrl: 'http://127.0.0.1:33333',
      publicBaseUrl: 'https://zavorth.example',
      now: () => new Date('2026-04-11T10:00:00.000Z'),
    });
    const providerDoctorService = {
      run: jest.fn(async () => ({
        checkedAt: '2026-04-11T10:01:00.000Z',
        status: 'failed',
        summary: 'Doctor encontrou pendencias.',
        command: 'npm run test:channels:smoke',
        items: [
          {
            channelId: 'slack',
            mode: 'native',
            enabled: true,
            configured: false,
            status: 'failed',
            summary: 'Slack precisa de credenciais.',
            error: 'Campos ausentes.',
            recommendedAction: 'npm run test:channels:smoke',
            details: ['Preencha SLACK_BOT_TOKEN.'],
          },
        ],
      })),
    };

    return {
      root,
      envFilePath,
      providerDoctorService,
      service: new ChannelSetupAssistantService({
        installService,
        providerDoctorService: asPartial(providerDoctorService),
        now: () => new Date('2026-04-11T10:00:00.000Z'),
      }),
    };
  }

  it('builds a natural setup session for a selected channel and mode', () => {
    const { service } = createService('SLACK_TRANSPORT=local\n');

    const session = service.buildSession({
      channelId: 'slack',
      mode: 'native',
    });

    expect(session.status).toBe('needs_config');
    expect(session.selected).toEqual(expect.objectContaining({
      channelId: 'slack',
      setupMode: 'native',
      recommendedMode: 'local',
      webhookUrl: 'https://zavorth.example/api/webhooks/slack',
    }));
    expect(session.naturalReply).toContain('Slack');
    expect(session.nextActions[0]).toEqual(expect.objectContaining({
      id: 'fill-env',
    }));
  });

  it('applies the safe scaffold and returns the refreshed assistant state', async () => {
    const { service, envFilePath, root } = createService();

    const result = await service.apply({
      channelId: 'signal',
      mode: 'signal-cli',
      requestedBy: 'test',
    });

    const envText = fs.readFileSync(envFilePath, 'utf8');
    expect(result.applyReport.channelId).toBe('signal');
    expect(result.applyReport.directoriesCreated).toEqual(expect.arrayContaining([
      path.join(root, 'data', 'signal-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ]));
    expect(envText).toContain('SIGNAL_ENABLED=false');
    expect(result.assistant.selected).toEqual(expect.objectContaining({
      channelId: 'signal',
      currentMode: 'signal-cli',
    }));
    expect(result.assistant.naturalReply).toContain('SIGNAL_ACCOUNT_NUMBER');
  });

  it('runs the provider doctor and highlights the selected channel item', async () => {
    const { service, providerDoctorService } = createService('SLACK_TRANSPORT=native\n');

    const result = await service.runDoctor({
      selectedId: 'slack',
      localOnly: true,
    });

    expect(providerDoctorService.run).toHaveBeenCalledWith({ localOnly: true });
    expect(result.doctor.status).toBe('failed');
    expect(result.selectedItem).toEqual(expect.objectContaining({
      channelId: 'slack',
      status: 'failed',
    }));
    expect(result.assistant.selected?.channelId).toBe('slack');
  });

  it('applies the scaffold with extraEntries credentials and saves them to the env file', async () => {
    const { service, envFilePath } = createService();

    const result = await service.apply({
      channelId: 'telegram',
      mode: 'native',
      extraEntries: [
        { key: 'TELEGRAM_BOT_TOKEN', value: '12345:my-bot-token' },
        { key: 'TELEGRAM_ALLOWED_USER_IDS', value: '987654321' },
      ],
      requestedBy: 'test',
    });

    const envText = fs.readFileSync(envFilePath, 'utf8');
    expect(result.applyReport.channelId).toBe('telegram');
    expect(envText).toContain('TELEGRAM_BOT_TOKEN=12345:my-bot-token');
    expect(envText).toContain('TELEGRAM_ALLOWED_USER_IDS=987654321');
    expect(result.assistant.selected?.missingEnvKeys).toEqual([]);
    expect(result.assistant.status).toBe('ready_to_validate');
  });

  it('filters out arbitrary unapproved env keys from extraEntries to prevent injection', async () => {
    const { service, envFilePath } = createService();

    const result = await service.apply({
      channelId: 'telegram',
      mode: 'native',
      extraEntries: [
        { key: 'TELEGRAM_BOT_TOKEN', value: '12345:my-bot-token' },
        { key: 'DATABASE_URL', value: 'mongodb://evil-url' },
      ],
      requestedBy: 'test',
    });

    const envText = fs.readFileSync(envFilePath, 'utf8');
    expect(result.applyReport.channelId).toBe('telegram');
    expect(envText).toContain('TELEGRAM_BOT_TOKEN=12345:my-bot-token');
    expect(envText).not.toContain('DATABASE_URL');
  });
});
