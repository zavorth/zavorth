import { RuntimeOfficialAccessService } from '../../../../../src/domain/channels/infrastructure/runtime-access/RuntimeOfficialAccessService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RuntimeOfficialAccessService', () => {
  it('can auto-trust the local host and validate the official remote access path', async () => {
    const initialReadiness = asPartial({
      checkedAt: '2026-04-06T10:00:00.000Z',
      runtime: {
        hostSupervisor: {
          active: true,
          pid: 100,
          owner: 'dev',
          startedAt: '2026-04-06T09:59:00.000Z',
          alive: true,
        },
        hostAuthorized: false,
      },
      local: {
        ready: true,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      nextSteps: [],
      summary: 'Zavorth pronto para uso local.',
    });
    const refreshedReadiness = asPartial({
      ...initialReadiness,
      runtime: {
        ...initialReadiness.runtime,
        hostAuthorized: true,
      },
      remote: {
        ready: true,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      summary: 'Zavorth pronto para uso local e remoto.',
    });
    const initialManifest = asPartial({
      local: {
        ready: true,
        appUrl: 'http://127.0.0.1:33333/dashboard',
        baseUrl: 'http://127.0.0.1:33333',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      auth: {
        authorizedHost: false,
      },
      commands: {
        start: 'npm run ops:start',
        remote: 'npm run ops:remote:official',
      },
      summary: 'Zavorth pronto para uso local.',
    });
    const refreshedManifest = asPartial({
      ...initialManifest,
      remote: {
        ready: true,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      auth: {
        authorizedHost: true,
      },
      summary: 'Zavorth pronto para uso local e remoto.',
    });

    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

    const service = new RuntimeOfficialAccessService({
      installJourneyService: asPartial({
        run: jest.fn().mockResolvedValue({
          summary: 'journey ok',
          manifest: initialManifest,
          startup: {
            readiness: initialReadiness,
          },
          bootstrapRepair: {
            final: {
              supervisedRuntime: {
                accessReadiness: initialReadiness,
              },
            },
          },
        }),
      }),
      accessReadinessService: asPartial({
        inspectLive: jest.fn().mockResolvedValue(refreshedReadiness),
      }),
      accessManifestService: asPartial({
        buildManifestFromReadiness: jest.fn().mockReturnValue(refreshedManifest),
      }),
      fetchImpl: asPartial(fetchImpl),
      webAuthToken: 'test-web-token',
    });

    const report = await service.prepare({
      autoTrustLocal: true,
    });

    expect(report.local.trust).toEqual(
      expect.objectContaining({
        attempted: true,
        applied: true,
        statusCode: 200,
      }),
    );
    expect(report.remote.ready).toBe(true);
    expect(report.remote.appProbe).toEqual(
      expect.objectContaining({
        ok: true,
        targetUrl: 'https://zavorth.example.com/zavorthControl',
      }),
    );
    expect(report.remote.authProbe).toEqual(
      expect.objectContaining({
        ok: true,
        targetUrl: 'https://zavorth.example.com/api/auth/validate',
      }),
    );
    expect(report.remote.issues).toEqual([]);
    expect(report.summary).toContain('official path');
    expect(report.tokenSource).toBe('env');
    expect(report.nextSteps[0] || '').not.toContain('ops:remote:official');
  });

  it('keeps the next steps explicit when remote access is not configured yet', async () => {
    const readiness = asPartial({
      checkedAt: '2026-04-06T10:00:00.000Z',
      runtime: {
        hostAuthorized: false,
      },
      local: {
        ready: false,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: null,
        appUrl: null,
      },
      nextSteps: [],
      summary: 'Bootstrap ainda pendente.',
    });
    const manifest = asPartial({
      local: {
        ready: false,
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: null,
        appUrl: null,
      },
      auth: {
        authorizedHost: false,
      },
      commands: {
        start: 'npm run ops:start',
        remote: 'npm run ops:remote:official',
      },
      summary: 'Bootstrap ainda pendente.',
    });

    const service = new RuntimeOfficialAccessService({
      installJourneyService: asPartial({
        run: jest.fn().mockResolvedValue({
          summary: 'journey pending',
          manifest,
          startup: {
            readiness,
          },
          bootstrapRepair: {
            final: {
              supervisedRuntime: {
                accessReadiness: readiness,
              },
            },
          },
        }),
      }),
      accessReadinessService: asPartial({
        inspectLive: jest.fn().mockResolvedValue(readiness),
      }),
      accessManifestService: asPartial({
        buildManifestFromReadiness: jest.fn().mockReturnValue(manifest),
      }),
      fetchImpl: asPartial(jest.fn()),
      webAuthToken: '',
      webAuthTokenFile: '',
    });

    const report = await service.prepare();

    expect(report.remote.ready).toBe(false);
    expect(report.remote.issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining('ZAVORTH_WEB_AUTH_TOKEN'),
        expect.stringContaining('ZAVORTH_PUBLIC_BASE_URL'),
      ]),
    );
    expect(report.tokenSource).toBe('missing');
    expect(report.nextSteps).toEqual(
      expect.arrayContaining([
        expect.stringContaining('zavorth go'),
        expect.stringContaining('/hostauth trust'),
        expect.stringContaining('ZAVORTH_WEB_AUTH_TOKEN'),
        expect.stringContaining('ZAVORTH_PUBLIC_BASE_URL'),
      ]),
    );
    expect(report.nextSteps.join('\n')).not.toContain('npm run ops:');
  });

  it('uses the one-command remote path as the main follow-up when a public URL exists but is not ready', async () => {
    const readiness = asPartial({
      checkedAt: '2026-04-06T10:00:00.000Z',
      runtime: {
        hostAuthorized: true,
      },
      local: {
        ready: true,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      nextSteps: [],
      summary: 'Zavorth pronto para uso local.',
    });
    const manifest = asPartial({
      local: {
        ready: true,
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
        requiresHttps: false,
      },
      auth: {
        authorizedHost: true,
      },
      commands: {
        start: 'npm run ops:start',
        remote: 'npm run ops:remote:official',
        remoteGo: 'npm run ops:remote:go',
      },
      summary: 'Zavorth pronto para uso local.',
    });

    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      });

    const service = new RuntimeOfficialAccessService({
      installJourneyService: asPartial({
        run: jest.fn().mockResolvedValue({
          summary: 'journey ok',
          manifest,
          startup: {
            readiness,
          },
          bootstrapRepair: {
            final: {
              supervisedRuntime: {
                accessReadiness: readiness,
              },
            },
          },
        }),
      }),
      accessReadinessService: asPartial({
        inspectLive: jest.fn().mockResolvedValue(readiness),
      }),
      accessManifestService: asPartial({
        buildManifestFromReadiness: jest.fn().mockReturnValue(manifest),
      }),
      fetchImpl: asPartial(fetchImpl),
      webAuthToken: 'test-web-token',
    });

    const report = await service.prepare();

    expect(report.nextSteps).toEqual(
      expect.arrayContaining([
        expect.stringContaining('zavorth go'),
      ]),
    );
    expect(report.nextSteps.join('\n')).not.toContain('npm run ops:remote:go');
  });

  it('explains probe failures when the public app or auth endpoint is not reachable', async () => {
    const readiness = asPartial({
      checkedAt: '2026-04-06T10:00:00.000Z',
      runtime: {
        hostAuthorized: true,
      },
      local: {
        ready: true,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      nextSteps: [],
      summary: 'Zavorth pronto para uso local.',
    });
    const manifest = asPartial({
      local: {
        ready: true,
        appUrl: 'http://127.0.0.1:33333/dashboard',
        baseUrl: 'http://127.0.0.1:33333',
      },
      remote: {
        ready: false,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
        requiresHttps: false,
      },
      auth: {
        authorizedHost: true,
      },
      commands: {
        start: 'npm run ops:start',
        remote: 'npm run ops:remote:official',
      },
      summary: 'Zavorth pronto para uso local.',
    });

    const fetchImpl = jest
      .fn()
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      });

    const service = new RuntimeOfficialAccessService({
      installJourneyService: asPartial({
        run: jest.fn().mockResolvedValue({
          summary: 'journey ok',
          manifest,
          startup: {
            readiness,
          },
          bootstrapRepair: {
            final: {
              supervisedRuntime: {
                accessReadiness: readiness,
              },
            },
          },
        }),
      }),
      accessReadinessService: asPartial({
        inspectLive: jest.fn().mockResolvedValue(readiness),
      }),
      accessManifestService: asPartial({
        buildManifestFromReadiness: jest.fn().mockReturnValue(manifest),
      }),
      fetchImpl: asPartial(fetchImpl),
      webAuthToken: 'test-web-token',
    });

    const report = await service.prepare();

    expect(report.remote.ready).toBe(false);
    expect(report.remote.issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining('remote Home probe failed'),
        expect.stringContaining('/api/auth/validate'),
      ]),
    );
  });

  it('treats remote probe failures as inconclusive when readiness already validated the remote app', async () => {
    const readiness = asPartial({
      checkedAt: '2026-04-06T10:00:00.000Z',
      runtime: {
        hostAuthorized: true,
      },
      local: {
        ready: true,
        baseUrl: 'http://127.0.0.1:33333',
        appUrl: 'http://127.0.0.1:33333/dashboard',
      },
      remote: {
        ready: true,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
      },
      nextSteps: [],
      summary: 'Zavorth pronto para uso local e remoto.',
    });
    const manifest = asPartial({
      local: {
        ready: true,
        appUrl: 'http://127.0.0.1:33333/dashboard',
        baseUrl: 'http://127.0.0.1:33333',
      },
      remote: {
        ready: true,
        baseUrl: 'https://zavorth.example.com',
        appUrl: 'https://zavorth.example.com/zavorthControl',
        requiresHttps: false,
      },
      auth: {
        authorizedHost: true,
      },
      commands: {
        start: 'npm run ops:start',
        remote: 'npm run ops:remote:official',
        remoteGo: 'npm run ops:remote:go',
      },
      summary: 'Zavorth pronto para uso local e remoto.',
    });

    const fetchImpl = jest
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockRejectedValueOnce(new Error('fetch failed'));

    const service = new RuntimeOfficialAccessService({
      installJourneyService: asPartial({
        run: jest.fn().mockResolvedValue({
          summary: 'journey ok',
          manifest,
          startup: {
            readiness,
          },
          bootstrapRepair: {
            final: {
              supervisedRuntime: {
                accessReadiness: readiness,
              },
            },
          },
        }),
      }),
      accessReadinessService: asPartial({
        inspectLive: jest.fn().mockResolvedValue(readiness),
      }),
      accessManifestService: asPartial({
        buildManifestFromReadiness: jest.fn().mockReturnValue(manifest),
      }),
      fetchImpl: asPartial(fetchImpl),
      webAuthToken: 'test-web-token',
    });

    const report = await service.prepare();

    expect(report.remote.ready).toBe(true);
    expect(report.remote.issues).toEqual([]);
    expect(report.summary).toContain('local and remote');
    expect(report.nextSteps[0] || '').not.toContain('ops:remote:go');
  });
});


