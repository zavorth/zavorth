import {
  parseChannelPluginCatalog,
} from '../../../../../src/domain/channels/application/plugins/ChannelPluginCatalogContract.js';

describe('ChannelPluginCatalogContract (P8/S0 declarative activation)', () => {
  const validCatalog = {
    version: 1,
    plugins: [
      { id: 'telegram', enabled: true, primary: true },
      { id: 'discord', enabled: true },
      { id: 'irc', enabled: false },
    ],
  };

  it('parses a valid catalog applying flag defaults', () => {
    const parsed = parseChannelPluginCatalog({
      version: 1,
      plugins: [{ id: 'telegram' }, { id: 'discord', primary: false }],
    });
    expect(parsed.plugins[0]).toMatchObject({ id: 'telegram', enabled: true, primary: false, credentials: {} });
    expect(parsed.plugins[1]).toMatchObject({ enabled: true, primary: false });
  });

  it('rejects an unknown root key (strict)', () => {
    expect(() => parseChannelPluginCatalog({ ...validCatalog, extra: 1 })).toThrow(/Invalid channel plugin catalog/);
  });

  it('rejects an unknown entry key (strict)', () => {
    const bad = {
      version: 1,
      plugins: [{ id: 'telegram', enabled: true, primary: true, secretValue: 'hunting-for-secrets' }],
    };
    expect(() => parseChannelPluginCatalog(bad)).toThrow();
  });

  it('rejects a wrong catalog version', () => {
    expect(() => parseChannelPluginCatalog({ version: 2, plugins: [{ id: 'telegram' }] })).toThrow();
  });

  it('rejects an empty plugin list', () => {
    expect(() => parseChannelPluginCatalog({ version: 1, plugins: [] })).toThrow();
  });

  it('rejects credential values that are not environment variable references', () => {
    const bad = {
      version: 1,
      plugins: [{ id: 'telegram', credentials: { botToken: '123456:ABC-DEF_secret_value' } }],
    };
    expect(() => parseChannelPluginCatalog(bad)).toThrow(/environment variable NAME/);
  });

  it('accepts credential references that look like env names', () => {
    const ok = {
      version: 1,
      plugins: [{ id: 'slack', credentials: { botToken: 'SLACK_BOT_TOKEN' } }],
    };
    expect(parseChannelPluginCatalog(ok).plugins[0].credentials).toEqual({ botToken: 'SLACK_BOT_TOKEN' });
  });

  it('rejects a malformed plugin id', () => {
    expect(() => parseChannelPluginCatalog({ version: 1, plugins: [{ id: 'Bad Id' }] })).toThrow();
  });
});
