import fs from 'fs';
import os from 'os';
import path from 'path';
import { TaskRouteStoreService } from '../../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';
import { TaskRouteService } from '../../../../../src/domain/providers/infrastructure/llm/TaskRouteService';
import { TaskRouteSurfaceCommands } from '../../../../../src/domain/providers/infrastructure/llm/TaskRouteSurfaceCommands';

describe('TaskRouteSurfaceCommands', () => {
  let tmp: string;
  let commands: TaskRouteSurfaceCommands;
  const usable = () => true;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-task-route-cmds-'));
    commands = new TaskRouteSurfaceCommands(new TaskRouteService({ store: new TaskRouteStoreService(tmp) }));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const ctx = () => ({
    userId: '77',
    surface: 'telegram',
    isProviderUsable: usable,
    resolveSelection: (target: string) => {
      const [provider, model] = target.split('/');
      if (!provider) return null;
      return { effectiveProviderName: provider, modelName: model || null };
    },
    defaultModelForProvider: (provider: string) => (provider === 'gemini' ? 'gemini-3.8-flash' : ''),
    usageTargets: () => ['gemini', 'openai', 'deepseek'],
  });

  it('shares user scope across surfaces', () => {
    expect(commands.resolveScope({ userId: '99', surface: 'telegram', isProviderUsable: usable })).toBe('user:99');
    expect(commands.resolveScope({ userId: '99', surface: 'discord', isProviderUsable: usable })).toBe('user:99');
  });

  it('handles status with usage', () => {
    const result = commands.handleRouteArgs(ctx(), 'status');
    expect(result.handled).toBe(true);
    expect(result.text).toMatch(/No task routes configured/i);
    expect(result.text).toMatch(/\/routes set/i);
  });

  it('sets a route with effort and role', () => {
    const result = commands.handleRouteArgs(
      ctx(),
      'set code gemini/gemini-3.8-flash effort high role strong',
    );
    expect(result.handled).toBe(true);
    expect(result.text).toMatch(/Task route saved/i);
    expect(result.text).toMatch(/code: gemini\/gemini-3.8-flash effort=high role=strong/i);
  });

  it('rejects invalid effort', () => {
    const result = commands.handleRouteArgs(ctx(), 'set code gemini/gemini effort turbo');
    expect(result.handled).toBe(true);
    expect(result.text).toMatch(/Invalid effort "turbo"/i);
    expect(result.text).toMatch(/none, minimal, low, medium, high, xhigh, max, adaptive, enabled/i);
  });

  it('rejects invalid role', () => {
    const result = commands.handleRouteArgs(ctx(), 'set code gemini/gemini role boss');
    expect(result.handled).toBe(true);
    expect(result.text).toMatch(/Invalid role "boss"/i);
  });

  it('removes a route', () => {
    commands.handleRouteArgs(ctx(), 'set code gemini/gemini-3.8-flash effort high');
    const remove = commands.handleRouteArgs(ctx(), 'remove code');
    expect(remove.handled).toBe(true);
    expect(remove.text).toMatch(/Removed task route "code"/i);
    expect(remove.text).toMatch(/No task routes configured/i);
  });

  it('returns usage for incomplete set', () => {
    const result = commands.handleRouteArgs(ctx(), 'set code');
    expect(result.handled).toBe(true);
    expect(result.text).toMatch(/Usage: \/routes/i);
  });

  it('does not claim unknown verbs', () => {
    const result = commands.handleRouteArgs(ctx(), 'teleport gemini');
    expect(result.handled).toBe(false);
    expect(result.text).toBeNull();
  });
});
