import fs from 'fs';
import os from 'os';
import path from 'path';
import { ConfigureLlmProfileTool } from '../../../../src/domain/ecosystem/tools/ConfigureLlmProfileTool';
import { TaskRouteStoreService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService';

describe('ConfigureLlmProfileTool task routes', () => {
  let tmp: string;
  let routeStore: TaskRouteStoreService;
  let tool: ConfigureLlmProfileTool;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-llm-route-'));
    routeStore = new TaskRouteStoreService(path.join(tmp, 'routes'));
    tool = new ConfigureLlmProfileTool({
      routeScopeId: 'user:tool-test',
      taskRouteService: new TaskRouteService({ store: routeStore }),
    });
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('sets, lists, and removes a task route', async () => {
    const setResult = JSON.parse(await tool.execute({
      action: 'set_route',
      taskKey: 'code',
      providerName: 'gemini',
      modelName: 'gemini-3.8-flash',
      effort: 'high',
      routeRole: 'strong',
    }));
    expect(setResult.status).toBe('success');
    expect(setResult.key).toBe('code');
    expect(setResult.routes.code).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
      role: 'strong',
    });

    const listResult = JSON.parse(await tool.execute({ action: 'list_routes' }));
    expect(listResult.status).toBe('success');
    expect(listResult.count).toBe(1);
    expect(listResult.routes[0].key).toBe('code');

    const removeResult = JSON.parse(await tool.execute({ action: 'remove_route', taskKey: 'code' }));
    expect(removeResult.status).toBe('success');
    expect(removeResult.removed).toBe(true);

    const after = JSON.parse(await tool.execute({ action: 'list_routes' }));
    expect(after.count).toBe(0);
  });

  it('rejects invalid effort on set_route', async () => {
    await expect(tool.execute({
      action: 'set_route',
      taskKey: 'code',
      providerName: 'gemini',
      effort: 'turbo',
    })).rejects.toThrow(/Invalid effort/i);
  });

  it('rejects set_route without taskKey', async () => {
    await expect(tool.execute({
      action: 'set_route',
      providerName: 'gemini',
    })).rejects.toThrow(/taskKey/i);
  });

  it('rejects unknown actions', async () => {
    await expect(tool.execute({ action: 'teleport' })).rejects.toThrow(/Action is invalid/i);
  });
});
