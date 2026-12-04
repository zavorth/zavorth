import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../src/shared/config/index.js';
import { ZavorthControlService } from '../../../src/application/services/ZavorthControlService.js';
import { createTestLogRepo, fetchZavorthControlJson } from '../../helpers/zavorthControlWebTestUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// Real HTTP servers boot in these suites; give them room beyond the 5s default.
jest.setTimeout(60_000);

describe('ZavorthControl channel mesh', () => {
  const logRepo = createTestLogRepo();
  const originalWebAuthToken = config.zavorthWebAuthToken;
  const originalZavorthControlRuntimeStateFile = config.zavorthControlRuntimeStateFile;
  const tempDirs: string[] = [];

  beforeEach(() => {
    config.zavorthWebAuthToken = 'web-secret';
  });

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
    config.zavorthControlRuntimeStateFile = originalZavorthControlRuntimeStateFile;
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('serves the channel mesh through the classic zavorthControl api', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-mesh-'));
    tempDirs.push(root);
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const channelMeshService = {
      buildSnapshot: jest.fn(() => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          total: 5,
          ready: 3,
          partial: 1,
          planned: 1,
          disabled: 0,
          configured: 4,
          sessionSendReady: 3,
          attachments: 3,
          groupPolicy: 4,
        },
        entries: [
          {
            id: 'telegram',
            label: 'Telegram',
            readiness: 'ready',
            operatorSummary: 'sessions_send pronto.',
          },
        ],
        selected: {
          id: 'slack',
          label: 'Slack',
          readiness: 'planned',
          operatorSummary: 'planejado.',
        },
        featuredIds: ['slack'],
        narrative: {
          headline: 'Channel Mesh expoe 5 canal(is).',
          operatorSummary: '3 prontos, 1 parcial e 1 planejado.',
        },
      })),
    };

    const service = new ZavorthControlService(logRepo, {
      channelMeshService: asPartial(channelMeshService),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/channels',
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({
          total: 5,
          ready: 3,
          planned: 1,
        }),
        selected: expect.objectContaining({
          id: 'slack',
        }),
      }),
    );
  });

  it('executes channel actions through the classic zavorthControl api', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-actions-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'channel-mesh-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const channelMeshService = {
      buildSnapshot: jest.fn(({ selectedId }: unknown = {}) => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          total: 5,
          ready: 3,
          partial: 1,
          planned: 1,
          disabled: 0,
          configured: 4,
          sessionSendReady: 3,
          attachments: 3,
          groupPolicy: 4,
        },
        entries: [],
        selected: {
          id: selectedId || 'telegram',
          label: 'Telegram',
          readiness: 'ready',
          operatorSummary: 'sessions_send pronto.',
          actions: [{ id: 'telegram:broadcast-test', label: 'Testar broadcast', kind: 'broadcast-test', command: '/channels broadcast-test telegram' }],
        },
        featuredIds: ['telegram'],
        narrative: {
          headline: 'Channel Mesh expoe 5 canal(is).',
          operatorSummary: '3 prontos, 1 parcial e 1 planejado.',
        },
      })),
    };
    const channelActionService = {
      execute: jest.fn(async () => ({
        generatedAt: '2026-04-02T12:05:00.000Z',
        channelId: 'telegram',
        actionId: 'broadcast-test',
        status: 'applied',
        ok: true,
        summary: 'Teste de broadcast enviado para Telegram.',
        details: ['Recipientes previstos: 2.'],
        selected: {
          id: 'telegram',
          label: 'Telegram',
        },
        snapshot: channelMeshService.buildSnapshot({ selectedId: 'telegram' }),
      })),
    };

    const service = new ZavorthControlService(logRepo, {
      channelMeshService: asPartial(channelMeshService),
      channelActionService: asPartial(channelActionService),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/channels/actions',
      {
        token: 'channel-mesh-secret',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            channelId: 'telegram',
            actionId: 'broadcast-test',
          }),
        },
      },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(channelActionService.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'telegram',
        actionId: 'broadcast-test',
      }),
    );
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        result: expect.objectContaining({
          summary: 'Teste de broadcast enviado para Telegram.',
        }),
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'telegram',
          }),
        }),
      }),
    );
  });

  it('late-binds Discord broadcast gateways into the classic zavorthControl action plane', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-discord-'));
    tempDirs.push(root);
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const channelMeshService = {
      buildSnapshot: jest.fn(({ selectedId }: unknown = {}) => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          total: 5,
          ready: 4,
          partial: 0,
          planned: 1,
          disabled: 0,
          configured: 4,
          sessionSendReady: 4,
          attachments: 4,
          groupPolicy: 4,
        },
        entries: [],
        selected: {
          id: selectedId || 'discord',
          label: 'Discord',
          readiness: 'ready',
          defaultRouteAllowed: true,
          transport: 'native',
          summary: 'Canal pronto.',
          operatorSummary: 'policy por grupo disponivel.',
          actionHint: 'Use slash commands.',
          notes: [],
          features: {
            inbound: true,
            outbound: true,
            sessionList: true,
            sessionHistory: true,
            sessionSend: true,
            sessionSpawn: false,
            attachments: true,
            threads: true,
            groupPolicy: true,
            identityHints: true,
          },
          actions: [{ id: 'discord:broadcast-test', label: 'Testar broadcast', kind: 'broadcast-test', command: '/channels broadcast-test discord' }],
        },
        featuredIds: ['discord'],
        narrative: {
          headline: 'Channel Mesh expoe 5 canal(is).',
          operatorSummary: '4 prontos e 1 planejado.',
        },
      })),
    };
    const broadcast = jest.fn(async () => undefined);
    const resolveBroadcastRecipients = jest.fn(() => ['discord:owner']);
    config.zavorthWebAuthToken = 'channel-mesh-secret';
    const service = new ZavorthControlService(logRepo, {
      channelMeshService: asPartial(channelMeshService),
    });
    service.attachChannelBroadcastGateways({
      discord: asPartial({
        supportsRoleAwareBroadcast: true,
        resolveBroadcastRecipients,
        broadcast,
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/channels/actions',
      {
        token: 'channel-mesh-secret',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            channelId: 'discord',
            actionId: 'broadcast-test',
          }),
        },
      },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(resolveBroadcastRecipients).toHaveBeenCalledWith(['admin', 'operator']);
    expect(broadcast).toHaveBeenCalledWith(expect.stringContaining('Test of Channel Mesh at Discord'), ['admin', 'operator']);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        result: expect.objectContaining({
          summary: 'Broadcast test sent to Discord.',
        }),
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'discord',
          }),
        }),
      }),
    );
  });

  it('late-binds Slack broadcast gateways into the classic zavorthControl action plane', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-slack-'));
    tempDirs.push(root);
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const channelMeshService = {
      buildSnapshot: jest.fn(({ selectedId }: unknown = {}) => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          total: 5,
          ready: 3,
          partial: 2,
          planned: 0,
          disabled: 0,
          configured: 5,
          sessionSendReady: 3,
          attachments: 4,
          groupPolicy: 5,
        },
        entries: [],
        selected: {
          id: selectedId || 'slack',
          label: 'Slack',
          readiness: 'partial',
          defaultRouteAllowed: true,
          transport: 'local',
          summary: 'Canal parcial, mas com outbox local pronto para teste.',
          operatorSummary: 'policy por grupo disponivel.',
          actionHint: 'Prepare onboarding e valide o outbox local.',
          notes: [],
          features: {
            inbound: true,
            outbound: true,
            sessionList: true,
            sessionHistory: true,
            sessionSend: false,
            sessionSpawn: false,
            attachments: true,
            threads: true,
            groupPolicy: true,
            identityHints: true,
          },
          actions: [{ id: 'slack:broadcast-test', label: 'Testar broadcast', kind: 'broadcast-test', command: '/channels broadcast-test slack' }],
        },
        featuredIds: ['slack'],
        narrative: {
          headline: 'Channel Mesh expoe 5 canal(is).',
          operatorSummary: '3 prontos e 2 parciais.',
        },
      })),
    };
    const broadcast = jest.fn(async () => undefined);
    const resolveBroadcastRecipients = jest.fn(() => ['slack:ops']);
    config.zavorthWebAuthToken = 'channel-mesh-secret';
    const service = new ZavorthControlService(logRepo, {
      channelMeshService: asPartial(channelMeshService),
    });
    service.attachChannelBroadcastGateways({
      slack: asPartial({
        supportsRoleAwareBroadcast: false,
        resolveBroadcastRecipients,
        broadcast,
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/channels/actions',
      {
        token: 'channel-mesh-secret',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            channelId: 'slack',
            actionId: 'broadcast-test',
          }),
        },
      },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(resolveBroadcastRecipients).toHaveBeenCalledWith([]);
    expect(broadcast).toHaveBeenCalledWith(expect.stringContaining('Test of Channel Mesh at Slack'), []);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        result: expect.objectContaining({
          summary: 'Broadcast test sent to Slack.',
        }),
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'slack',
          }),
        }),
      }),
    );
  });

  it('reflects web sessionSend and sessionSpawn when the runtime is attached', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-web-runtime-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn(() => []),
        getTask: jest.fn(),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial({
        resolvePermissionReference: jest.fn(),
        shortPermissionId: jest.fn(),
        handlePermissionCallback: jest.fn(),
        formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
      }),
      webUserId: '1',
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/web/channels?selectedId=web',
      { token: 'web-secret' },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'web',
            features: expect.objectContaining({
              sessionSend: true,
              sessionSpawn: true,
            }),
          }),
        }),
      }),
    );
  });

  it('reflects discord runtime descriptors from a live broadcast gateway', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-discord-runtime-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const service = new ZavorthControlService(logRepo);
    service.attachChannelBroadcastGateways({
      discord: asPartial({
        supportsRoleAwareBroadcast: true,
        resolveBroadcastRecipients: jest.fn(() => ['discord:owner']),
        broadcast: jest.fn(async () => undefined),
        isStarted: jest.fn(() => true),
        getIdentityHints: jest.fn(() => ({
          linkedBy: 'discord-native-gateway',
          verificationMethod: 'discord-bot-token',
        })),
        readStatus: jest.fn(() => ({
          mode: 'native',
          enabled: true,
          started: true,
          lastError: null,
        })),
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/web/channels?selectedId=discord',
      { token: 'web-secret' },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'discord',
            readiness: 'ready',
            transport: 'native',
            features: expect.objectContaining({
              threads: true,
              attachments: true,
              groupPolicy: true,
              identityHints: true,
            }),
            notes: expect.arrayContaining([
              'Discord gateway attached to the Zavorth operational mesh.',
              'Discord runtime operating in native mode.',
            ]),
          }),
        }),
      }),
    );
  });

  it('reflects telegram runtime adapters from a live broadcast gateway', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-telegram-runtime-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn(() => []),
        getTask: jest.fn(),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial({
        resolvePermissionReference: jest.fn(),
        shortPermissionId: jest.fn(),
        handlePermissionCallback: jest.fn(),
        formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
      }),
      webUserId: '1',
    });
    service.attachChannelBroadcastGateways({
      telegram: asPartial({
        supportsRoleAwareBroadcast: true,
        resolveBroadcastRecipients: jest.fn(() => ['telegram:admin']),
        broadcast: jest.fn(async () => undefined),
        isStarted: jest.fn(() => true),
        getIdentityHints: jest.fn(() => ({
          linkedBy: 'telegram-bot-gateway',
          verificationMethod: 'telegram-bot-token',
        })),
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/web/channels?selectedId=telegram',
      { token: 'web-secret' },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'telegram',
            readiness: 'ready',
            transport: 'native',
            features: expect.objectContaining({
              sessionSend: true,
              groupPolicy: true,
              identityHints: true,
            }),
            notes: expect.arrayContaining([
              'Telegram gateway attached to the Zavorth operational mesh.',
              'Telegram surface active in the current runtime.',
            ]),
          }),
        }),
      }),
    );
  });

  it('reflects slack runtime adapters from a live broadcast gateway', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-slack-runtime-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn(() => []),
        getTask: jest.fn(),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial({
        resolvePermissionReference: jest.fn(),
        shortPermissionId: jest.fn(),
        handlePermissionCallback: jest.fn(),
        formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
      }),
      webUserId: '1',
    });
    service.attachChannelBroadcastGateways({
      slack: asPartial({
        supportsRoleAwareBroadcast: false,
        resolveBroadcastRecipients: jest.fn(() => ['slack:ops']),
        broadcast: jest.fn(async () => undefined),
        isStarted: jest.fn(() => true),
        getIdentityHints: jest.fn(() => ({
          linkedBy: 'slack-gateway',
          verificationMethod: 'slack-web-api',
        })),
        readStatus: jest.fn(() => ({
          mode: 'native',
          enabled: true,
          started: true,
          recipientsConfigured: 1,
          workspaceId: 'workspace-1',
          transport: 'native',
          lastError: null,
        })),
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/web/channels?selectedId=slack',
      { token: 'web-secret' },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'slack',
            readiness: 'ready',
            transport: 'native',
            features: expect.objectContaining({
              sessionSend: true,
              threads: true,
              attachments: true,
              groupPolicy: true,
              identityHints: true,
            }),
            notes: expect.arrayContaining([
              'Slack gateway attached to the Zavorth operational mesh.',
              'Slack runtime operating in native Web API mode.',
              'Slack workspace configured at workspace-1.',
            ]),
          }),
        }),
      }),
    );
  });

  it('reflects whatsapp runtime adapters from a live broadcast gateway', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-channel-whatsapp-runtime-'));
    tempDirs.push(root);
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');

    const service = new ZavorthControlService(logRepo);
    service.attachChatRuntime({
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      taskManager: asPartial({
        getRecentTasksByChat: jest.fn(() => []),
        getTask: jest.fn(),
      }),
      parser: asPartial({
        parse: jest.fn(),
      }),
      taskOrchestrationController: asPartial({
        handleTaskMessage: jest.fn(),
      }),
      permissionController: asPartial({
        resolvePermissionReference: jest.fn(),
        shortPermissionId: jest.fn(),
        handlePermissionCallback: jest.fn(),
        formatPermissionCreatedMessage: jest.fn(() => 'Permissao pendente'),
      }),
      webUserId: '1',
    });
    service.attachChannelBroadcastGateways({
      whatsapp: asPartial({
        supportsRoleAwareBroadcast: false,
        resolveBroadcastRecipients: jest.fn(() => ['5511999999999']),
        broadcast: jest.fn(async () => undefined),
        isStarted: jest.fn(() => true),
        getIdentityHints: jest.fn(() => ({
          linkedBy: 'whatsapp-gateway',
          verificationMethod: 'whatsapp-cloud-api',
        })),
        readStatus: jest.fn(() => ({
          mode: 'cloud-api',
          provider: 'cloud-api',
          enabled: true,
          started: true,
          recipientsConfigured: 1,
          providerConfigured: true,
          providerDecision: 'Cloud API conectada; webhook verification, inbound e outbound oficial estao ativos.',
          phoneNumberId: '1234567890',
          webhookConfigured: true,
          lastError: null,
        })),
      }),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/web/channels?selectedId=whatsapp',
      { token: 'web-secret' },
    );
    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        ok: true,
        channels: expect.objectContaining({
          selected: expect.objectContaining({
            id: 'whatsapp',
            readiness: 'ready',
            transport: 'webhook',
            features: expect.objectContaining({
              sessionSend: true,
              inbound: true,
              outbound: true,
              attachments: true,
              threads: false,
              groupPolicy: true,
              identityHints: true,
            }),
            notes: expect.arrayContaining([
              'WhatsApp gateway attached to the Zavorth operational mesh.',
              'WhatsApp runtime operating through Meta Cloud API.',
              'Cloud API conectada; webhook verification, inbound e outbound oficial estao ativos.',
              'Phone number id configured at 1234567890.',
            ]),
          }),
        }),
      }),
    );
  });
});
