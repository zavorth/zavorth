import fs from 'fs';
import os from 'os';
import path from 'path';
import { TaskRouteStoreService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService';
import { resolveWorkspaceLlmStrategy } from '../../../../src/domain/providers/application/WorkspaceLlmProfile.js';

describe('resolveWorkspaceLlmStrategy task routes', () => {
  let tmp: string;
  let service: TaskRouteService;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ws-routes-'));
    service = new TaskRouteService({ store: new TaskRouteStoreService(tmp) });
    service.setRoute('route-test-scope', 'code/debugging', {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
      role: 'strong',
    }, 'system');
    service.setRoute('route-test-scope', '*', {
      provider: 'deepseek',
      model: 'deepseek-chat',
      effort: 'low',
    }, 'system');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('prefers subtype route binding and effort', () => {
    const strategy = resolveWorkspaceLlmStrategy('code', 'debugging', {
      configuredProviderName: 'openai',
      isProviderUsable: () => true,
      roleScopeId: 'route-test-scope',
    });
    expect(strategy.providerName).toBe('gemini');
    expect(strategy.modelName).toBe('gemini-3.8-flash');
    expect(strategy.effort).toBe('high');
    expect(strategy.role).toBe('strong');
    expect(strategy.routeKey).toBe('code/debugging');
    expect(strategy.roleReason).toBe('task_route:code/debugging');
  });

  it('falls back to kind then global route', () => {
    const kindStrategy = resolveWorkspaceLlmStrategy('code', 'implementation', {
      configuredProviderName: 'openai',
      isProviderUsable: () => true,
      roleScopeId: 'route-test-scope',
    });
    expect(kindStrategy.routeKey).toBe('*');
    expect(kindStrategy.providerName).toBe('deepseek');
    expect(kindStrategy.effort).toBe('low');
  });

  it('keeps configured provider when no matching usable route', () => {
    const strategy = resolveWorkspaceLlmStrategy('research', 'summarization', {
      configuredProviderName: 'openai',
      isProviderUsable: (name) => name === 'openai',
      roleScopeId: 'route-test-scope',
    });
    expect(strategy.routeKey).toBeNull();
    expect(strategy.effort).toBeNull();
    expect(strategy.providerName).toBe('openai');
  });
});
