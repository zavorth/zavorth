import path from 'path';
import { resolveLegacyRuntimeDir } from '../../../src/domain/execution/infrastructure/agent/AgentRuntimeStoreFactory.js';

describe('resolveLegacyRuntimeDir', () => {
  it('keeps the compat legacy runtime beside the project database', () => {
    const dbPath = path.join(path.resolve('C:/repo/zavorth'), 'data', 'zavorth.db');
    expect(resolveLegacyRuntimeDir(dbPath)).toBe(path.join(path.resolve('C:/repo/zavorth'), 'data', 'runtime'));
  });

  it('does not pull the project legacy archive into an isolated home database', () => {
    const dbPath = path.join(path.resolve('C:/tmp/zavorth-home'), 'data', 'zavorth.db');
    expect(resolveLegacyRuntimeDir(dbPath)).toBe(path.join(path.resolve('C:/tmp/zavorth-home'), 'data', 'runtime'));
  });
});
