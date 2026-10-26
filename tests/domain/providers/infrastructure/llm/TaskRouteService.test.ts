import fs from 'fs';
import os from 'os';
import path from 'path';
import { TaskRouteStoreService } from '../../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';
import { TaskRouteService } from '../../../../../src/domain/providers/infrastructure/llm/TaskRouteService';

describe('TaskRouteService', () => {
  let tmp: string;
  let store: TaskRouteStoreService;
  let service: TaskRouteService;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-task-routes-'));
    store = new TaskRouteStoreService(tmp);
    service = new TaskRouteService({ store });
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('saves and lists a route binding', () => {
    service.setRoute('user:42', 'code', {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
      role: 'strong',
    }, 'slash');

    const listed = service.listRoutes('user:42');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      key: 'code',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
      role: 'strong',
    });
  });

  it('resolves subtype over kind over fallback', () => {
    service.setRoute('user:42', '*', { provider: 'opencode', model: 'any', effort: 'low' }, 'system');
    service.setRoute('user:42', 'code', { provider: 'deepseek', model: 'deepseek-chat', effort: 'medium' }, 'system');
    service.setRoute('user:42', 'code/debugging', { provider: 'gemini', model: 'gemini-3.8-flash', effort: 'high' }, 'system');

    expect(service.resolveRoute('user:42', 'code', 'debugging')?.key).toBe('code/debugging');
    expect(service.resolveRoute('user:42', 'code', 'implementation')?.key).toBe('code');
    expect(service.resolveRoute('user:42', 'research', 'web_research')?.key).toBe('*');
    expect(service.resolveRoute('user:42', 'code', 'general')?.key).toBe('code');
    expect(service.resolveRoute('user:42', 'code', 'unknown')?.key).toBe('code');
  });

  it('rejects invalid effort and role bindings', () => {
    expect(() =>
      service.setRoute('user:42', 'code', {
        provider: 'gemini',
        model: 'm',
        effort: 'mega' as never,
      }, 'system'),
    ).toThrow(/provider and a valid effort\/role/i);
    expect(() =>
      service.setRoute('user:42', 'code', {
        provider: 'gemini',
        model: 'm',
        role: 'boss' as never,
      }, 'system'),
    ).toThrow(/provider and a valid effort\/role/i);
    expect(() => service.setRoute('user:42', '', { provider: 'gemini', model: 'm' }, 'system')).toThrow(
      /key is required/i,
    );
  });

  it('removes a route by normalized key', () => {
    service.setRoute('user:42', 'code/debugging', { provider: 'gemini', model: 'g', effort: 'high' }, 'system');
    service.removeRoute('user:42', 'Code/Debugging', 'slash');
    expect(service.listRoutes('user:42')).toHaveLength(0);
    expect(service.resolveRoute('user:42', 'code', 'debugging')).toBeNull();
  });

  it('isolates scopes', () => {
    service.setRoute('user:1', 'code', { provider: 'gemini', model: 'g' }, 'system');
    expect(service.listRoutes('user:2')).toHaveLength(0);
  });
});
