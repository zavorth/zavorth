import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthDelegateTool } from '../../../../src/domain/ecosystem/tools/ZavorthDelegateTool';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService';
import { TaskRouteStoreService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteStoreService';

describe('ZavorthDelegateTool', () => {
  let tool: ZavorthDelegateTool;
  let tempDir: string;
  let routeDir: string;
  let routeService: TaskRouteService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'delegate-test-'));
    routeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'delegate-routes-'));
    routeService = new TaskRouteService({ store: new TaskRouteStoreService(routeDir) });
    tool = new ZavorthDelegateTool({ storageDir: tempDir, taskRouteService: routeService });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.rmSync(routeDir, { recursive: true, force: true });
  });

  it('exposes correct name', () => {
    expect(tool.name).toBe('zavorth_delegate');
  });

  it('returns error when action is missing', async () => {
    const result = await tool.execute({});
    expect(result).toContain('Error');
  });

  it('delegates a task', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Research about TypeScript generics',
      role: 'researcher',
    });
    expect(result).toContain('Delegated task created');
    expect(result).toContain('researcher');
  });

  it('delegates a batch of tasks', async () => {
    const result = await tool.execute({
      action: 'delegate_batch',
      tasks: JSON.stringify([
        { task_description: 'Task 1', role: 'leaf' },
        { task_description: 'Task 2', role: 'executor' },
        { task_description: 'Task 3', role: 'reviewer' },
      ]),
    });
    expect(result).toContain('Batch');
    expect(result).toContain('3 tasks');
  });

  it('lists delegated tasks', async () => {
    await tool.execute({ action: 'delegate', task_description: 'Task A' });
    await tool.execute({ action: 'delegate', task_description: 'Task B' });
    const result = await tool.execute({ action: 'list' });
    expect(result).toContain('2');
  });

  it('gets task status', async () => {
    const delegate = await tool.execute({ action: 'delegate', task_description: 'Check me' });
    const idMatch = delegate.match(/ID: (del_\w+)/);
    expect(idMatch).toBeTruthy();
    const result = await tool.execute({ action: 'status', task_id: idMatch![1] });
    expect(result).toContain('Check me');
    expect(result).toContain('pending');
  });

  it('cancels a task', async () => {
    const delegate = await tool.execute({ action: 'delegate', task_description: 'Cancel me' });
    const idMatch = delegate.match(/ID: (del_\w+)/);
    const result = await tool.execute({ action: 'cancel', task_id: idMatch![1] });
    expect(result).toContain('cancelled');
  });

  it('returns error for invalid role', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Bad role',
      role: 'invalid_role',
    });
    expect(result).toContain('Error');
    expect(result).toContain('role');
  });

  it('returns error for missing task_description', async () => {
    const result = await tool.execute({ action: 'delegate' });
    expect(result).toContain('Error');
    expect(result).toContain('task_description');
  });

  it('supports hierarchical delegation', async () => {
    const parent = await tool.execute({ action: 'delegate', task_description: 'Parent task' });
    const parentId = parent.match(/ID: (del_\w+)/)![1];
    const child = await tool.execute({
      action: 'delegate',
      task_description: 'Child task',
      parent_id: parentId,
    });
    expect(child).toContain('Parent: ' + parentId);
  });

  it('supports asynchronous background delegation', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Build backend API in background',
      background: true,
    });
    expect(result).toContain('Delegated task created with execution plan');
    expect(result).toContain('planned (no background execution');
    expect(result).toContain('No specialist work was executed');
  });

  it('resolves explicit provider/model/effort spawn from call args', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Pinned spawn task',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
    });
    expect(result).toContain('Spawn requested: gemini/gemini-3.8-flash/effort=high');
    expect(result).toContain('Spawn resolved: gemini/gemini-3.8-flash/effort=high (source: call)');
  });

  it('splits provider from model slash syntax', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Slash syntax spawn',
      model: 'deepseek/deepseek-chat',
      effort: 'medium',
    });
    expect(result).toContain('Spawn requested: deepseek/deepseek-chat/effort=medium');
    expect(result).toContain('source: call');
  });

  it('rejects invalid effort with allowed list', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Bad effort',
      effort: 'mega',
    });
    expect(result).toContain('Error: invalid effort "mega"');
    expect(result).toContain('none, minimal, low, medium, high, xhigh');
  });

  it('auto-corrects a near-miss provider via fuzzy resolve', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Fuzzy provider spawn',
      provider: 'gemeni',
      model: 'gemini-3.8-flash',
    });
    expect(result).toContain('Spawn resolved: gemini/gemini-3.8-flash/effort=(none) (source: call)');
  });

  it('rejects unknown provider with nearest suggestions when ambiguous', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Unknown provider',
      provider: 'xyzzyplugh',
    });
    expect(result).toContain('Error: provider "xyzzyplugh" is not registered.');
  });

  it('prefers call spawn over persona modelPreference', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Call wins over persona',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      effort: 'low',
      context: JSON.stringify({ modelPreference: 'gemini/gemini-3.8-flash effort high' }),
    });
    expect(result).toContain('source: call');
    expect(result).toContain('Spawn resolved: anthropic/claude-sonnet-4-5/effort=low');
  });

  it('uses persona modelPreference when call has no spawn args', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Persona spawn',
      context: JSON.stringify({ modelPreference: 'gemini/gemini-3.8-flash effort high' }),
    });
    expect(result).toContain('Spawn resolved: gemini/gemini-3.8-flash/effort=high (source: persona)');
  });

  it('falls back to TaskRouteTable for role kind when no call/persona binding', async () => {
    routeService.setRoute('global', 'research', {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      effort: 'high',
    }, 'system');

    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Route-driven spawn',
      role: 'researcher',
    });
    expect(result).toContain('Spawn resolved: deepseek/deepseek-reasoner/effort=high (source: task_route, route: research)');
  });

  it('uses wildcard task route after kind miss', async () => {
    routeService.setRoute('global', '*', {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'medium',
    }, 'system');

    const result = await tool.execute({
      action: 'delegate',
      task_description: 'Wildcard route spawn',
      role: 'leaf',
    });
    expect(result).toContain('source: task_route, route: *');
  });

  it('inherits parent spawn binding for child task', async () => {
    const parent = await tool.execute({
      action: 'delegate',
      task_description: 'Parent with pin',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'high',
    });
    const parentId = parent.match(/ID: (del_\w+)/)![1];

    const child = await tool.execute({
      action: 'delegate',
      task_description: 'Child inherits pin',
      parent_id: parentId,
    });
    expect(child).toContain('Parent: ' + parentId);
    expect(child).toContain('Spawn resolved: gemini/gemini-3.8-flash/effort=high (source: parent)');
  });

  it('defaults to runtime default when no binding sources exist', async () => {
    const result = await tool.execute({
      action: 'delegate',
      task_description: 'No binding sources',
    });
    expect(result).toContain('Spawn resolved: (runtime default)/(runtime default)/effort=(none) (source: default)');
  });

  it('shows spawn receipt on status', async () => {
    const delegate = await tool.execute({
      action: 'delegate',
      task_description: 'Status with spawn',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      effort: 'low',
    });
    const taskId = delegate.match(/ID: (del_\w+)/)![1];
    const status = await tool.execute({ action: 'status', task_id: taskId });
    expect(status).toContain('Spawn resolved: gemini/gemini-3.8-flash/effort=low (source: call)');
  });

  it('supports per-task spawn overrides in batch', async () => {
    const result = await tool.execute({
      action: 'delegate_batch',
      tasks: JSON.stringify([
        { task_description: 'Batch pin', provider: 'gemini', model: 'gemini-3.8-flash', effort: 'high' },
        { task_description: 'Batch plain' },
      ]),
    });
    expect(result).toContain('Spawn bindings:');
    expect(result).toContain('gemini/gemini-3.8-flash (source: call)');
    expect(result).toContain('(runtime default)/(runtime default) (source: default)');
  });

  it('rejects invalid effort in batch task', async () => {
    const result = await tool.execute({
      action: 'delegate_batch',
      tasks: JSON.stringify([{ task_description: 'Batch bad effort', effort: 'ultra' }]),
    });
    expect(result).toContain('Error: invalid effort "ultra"');
  });
});
