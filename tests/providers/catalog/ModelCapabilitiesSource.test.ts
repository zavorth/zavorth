import { DynamicModelCatalogService } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import {
  resolveVisionSync,
  resolveVisionWithOptionalLive,
  setLiveVisionDepsForTests,
} from '../../../src/domain/providers/infrastructure/catalog/ModelCapabilitiesSource.js';

const NO_EVIDENCE = {
  providerId: 'openai',
  modelId: 'gpt-4o',
  protocol: 'openai_compatible',
} as const;

describe('resolveVisionSync', () => {
  it('prefers explicit plugin config over every other source', () => {
    const resolution = resolveVisionSync(
      { ...NO_EVIDENCE, pluginVision: true },
      { lookupAttachment: () => false },
    );
    expect(resolution).toEqual({ vision: true, source: 'config' });
  });

  it('honors explicit plugin vision=false even when the catalog says attachment', () => {
    const resolution = resolveVisionSync(
      { ...NO_EVIDENCE, protocol: 'claude_native', pluginVision: false },
      { lookupAttachment: () => true },
    );
    expect(resolution).toEqual({ vision: false, source: 'config' });
  });

  it('upgrades a non-vision protocol via static catalog attachment evidence', () => {
    const resolution = resolveVisionSync(NO_EVIDENCE, {
      lookupAttachment: () => true,
    });
    expect(resolution).toEqual({ vision: true, source: 'static-catalog' });
  });

  it('never downgrades a vision protocol when attachment evidence is absent', () => {
    const resolution = resolveVisionSync(
      { providerId: 'anthropic', modelId: 'claude-x', protocol: 'claude_native' },
      { lookupAttachment: () => false },
    );
    expect(resolution).toEqual({ vision: true, source: 'protocol-default' });
  });

  it('falls back to the protocol default without a model id', () => {
    const lookupAttachment = jest.fn();
    const resolution = resolveVisionSync(
      { providerId: 'openai', protocol: 'openai_compatible' },
      { lookupAttachment },
    );
    expect(resolution).toEqual({ vision: false, source: 'protocol-default' });
    expect(lookupAttachment).not.toHaveBeenCalled();
  });

  it('treats an unknown model as no evidence', () => {
    const resolution = resolveVisionSync(NO_EVIDENCE, {
      lookupAttachment: () => undefined,
    });
    expect(resolution).toEqual({ vision: false, source: 'protocol-default' });
  });

  it('uses the real catalog attachment lookup by default', () => {
    const spy = jest
      .spyOn(DynamicModelCatalogService, 'getModel')
      .mockReturnValue({
        id: 'gpt-4o',
        name: 'GPT-4o',
        attachment: true,
        providerId: 'openai',
        providerName: 'OpenAI',
      });
    try {
      const resolution = resolveVisionSync(NO_EVIDENCE);
      expect(resolution).toEqual({ vision: true, source: 'static-catalog' });
    } finally {
      spy.mockRestore();
    }
  });

  it('degrades to the protocol default when the catalog throws', () => {
    const spy = jest
      .spyOn(DynamicModelCatalogService, 'getModel')
      .mockImplementation(() => {
        throw new Error('catalog empty');
      });
    try {
      const resolution = resolveVisionSync(NO_EVIDENCE);
      expect(resolution).toEqual({ vision: false, source: 'protocol-default' });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('resolveVisionWithOptionalLive', () => {
  afterEach(() => {
    setLiveVisionDepsForTests(null);
    jest.restoreAllMocks();
  });

  it('performs no refresh when the live flag is off', async () => {
    const refreshCatalog = jest.fn();
    const resolution = await resolveVisionWithOptionalLive(NO_EVIDENCE, {
      env: {},
      refreshCatalog,
      lookupAttachment: () => undefined,
    });
    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(resolution).toEqual({ vision: false, source: 'protocol-default' });
  });

  it('returns static evidence without refreshing even when the flag is on', async () => {
    const refreshCatalog = jest.fn();
    const resolution = await resolveVisionWithOptionalLive(
      { providerId: 'anthropic', modelId: 'claude-x', protocol: 'claude_native' },
      {
        env: { ZAVORTH_LIVE_CATALOG: '1' },
        refreshCatalog,
        lookupAttachment: () => undefined,
      },
    );
    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(resolution).toEqual({ vision: true, source: 'protocol-default' });
  });

  it('never overrides explicit plugin vision=false via live lookup', async () => {
    const refreshCatalog = jest.fn();
    const resolution = await resolveVisionWithOptionalLive(
      { ...NO_EVIDENCE, pluginVision: false },
      {
        env: { ZAVORTH_LIVE_CATALOG: '1' },
        refreshCatalog,
        lookupAttachment: () => true,
      },
    );
    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(resolution).toEqual({ vision: false, source: 'config' });
  });

  it('refreshes and upgrades via live catalog evidence when the flag is on', async () => {
    let attachment: boolean | undefined;
    const refreshCatalog = jest.fn(async () => {
      attachment = true;
    });
    const resolution = await resolveVisionWithOptionalLive(NO_EVIDENCE, {
      env: { ZAVORTH_LIVE_CATALOG: 'true' },
      refreshCatalog,
      lookupAttachment: () => attachment,
    });
    expect(refreshCatalog).toHaveBeenCalledTimes(1);
    expect(resolution).toEqual({ vision: true, source: 'live-catalog' });
  });

  it('memoizes a successful refresh within the TTL', async () => {
    const refreshCatalog = jest.fn().mockResolvedValue(undefined);
    let nowMs = 1_000_000;
    const deps = {
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => undefined,
      now: () => nowMs,
    };
    await resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    await resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    expect(refreshCatalog).toHaveBeenCalledTimes(1);

    nowMs += 60 * 60 * 1000 + 1;
    await resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    expect(refreshCatalog).toHaveBeenCalledTimes(2);
  });

  it('applies a cooldown after a failed refresh', async () => {
    const refreshCatalog = jest.fn().mockRejectedValue(new Error('offline'));
    let nowMs = 1_000_000;
    const deps = {
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => undefined,
      now: () => nowMs,
    };
    await expect(
      resolveVisionWithOptionalLive(NO_EVIDENCE, deps),
    ).resolves.toEqual({ vision: false, source: 'protocol-default' });
    expect(refreshCatalog).toHaveBeenCalledTimes(1);

    await resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    expect(refreshCatalog).toHaveBeenCalledTimes(1);

    nowMs += 5 * 60 * 1000 + 1;
    await resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    expect(refreshCatalog).toHaveBeenCalledTimes(2);
  });

  it('shares a single in-flight refresh across concurrent callers', async () => {
    let release!: () => void;
    const refreshCatalog = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const deps = {
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => undefined,
    };
    const first = resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    const second = resolveVisionWithOptionalLive(NO_EVIDENCE, deps);
    release();
    await Promise.all([first, second]);
    expect(refreshCatalog).toHaveBeenCalledTimes(1);
  });
});
