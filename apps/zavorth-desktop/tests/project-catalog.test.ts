// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';
import {
  activeWorkspaceStore,
  loadProjects,
  projectsStore,
} from '../src/core/session/SessionBus';
import {
  isAbsoluteWorkspacePath,
  mapProjectRecord,
  mapProjectRecords,
  normalizeWorkspacePath,
} from '../src/core/session/ProjectCatalog';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';

const ALPHA = {
  id: 'alpha',
  name: 'Alpha',
  path: 'C:\\projects\\alpha',
  createdAt: 1,
} as const;

const BETA = {
  id: 'beta',
  name: 'Beta',
  path: '/home/operator/beta',
  createdAt: 2,
} as const;

function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...ALPHA, ...overrides };
}

describe('ProjectCatalog', () => {
  it('recognises the three absolute path shapes the desktop can open', () => {
    expect(isAbsoluteWorkspacePath('C:\\projects\\alpha')).toBe(true);
    expect(isAbsoluteWorkspacePath('d:/projects/alpha')).toBe(true);
    expect(isAbsoluteWorkspacePath('/home/operator/beta')).toBe(true);
    expect(isAbsoluteWorkspacePath('\\\\server\\share\\alpha')).toBe(true);
    expect(isAbsoluteWorkspacePath('projects\\alpha')).toBe(false);
    expect(isAbsoluteWorkspacePath('./alpha')).toBe(false);
  });

  it('compares paths without inventing a canonical filesystem form', () => {
    expect(normalizeWorkspacePath('C:\\Projects\\Alpha\\')).toBe('c:/projects/alpha');
    expect(normalizeWorkspacePath('/home/operator/beta')).toBe('/home/operator/beta');
  });

  it('maps a complete host record', () => {
    expect(mapProjectRecord(ALPHA)).toEqual({
      id: 'alpha',
      name: 'Alpha',
      path: 'C:\\projects\\alpha',
      createdAt: 1,
    });
  });

  it('drops records that cannot prove an absolute directory', () => {
    expect(mapProjectRecord(record({ path: 'projects/alpha' }))).toBeNull();
    expect(mapProjectRecord(record({ name: '   ' }))).toBeNull();
    expect(mapProjectRecord(record({ id: '' }))).toBeNull();
    expect(mapProjectRecord(record({ createdAt: 'yesterday' }))).toBeNull();
    expect(mapProjectRecord(null)).toBeNull();
    expect(mapProjectRecord([ALPHA])).toBeNull();
  });

  it('deduplicates by path and keeps the first occurrence', () => {
    const projects = mapProjectRecords([
      ALPHA,
      { ...ALPHA, id: 'alpha-again', name: 'Alpha again', path: 'c:\\PROJECTS\\alpha\\' },
      BETA,
    ]);

    expect(projects.map((project) => project.id)).toEqual(['alpha', 'beta']);
  });

  it('treats anything that is not a list as no answer', () => {
    expect(mapProjectRecords(null)).toEqual([]);
    expect(mapProjectRecords({ projects: [ALPHA] })).toEqual([]);
  });
});

describe('loadProjects', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    projectsStore.set([]);
    activeWorkspaceStore.set(null);
  });

  it('hydrates the list from the host and selects the first project', async () => {
    const sendIpc = vi.spyOn(desktopBridge, 'sendIpc').mockResolvedValue([ALPHA, BETA]);

    await loadProjects();

    expect(sendIpc).toHaveBeenCalledWith(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS);
    expect(projectsStore.get().map((project) => project.id)).toEqual(['alpha', 'beta']);
    expect(activeWorkspaceStore.get()?.id).toBe('alpha');
  });

  it('keeps the active project when the reload still lists it', async () => {
    projectsStore.set([ALPHA, BETA]);
    activeWorkspaceStore.set(BETA);
    vi.spyOn(desktopBridge, 'sendIpc').mockResolvedValue([ALPHA, BETA]);

    await loadProjects();

    expect(activeWorkspaceStore.get()?.id).toBe('beta');
  });

  it('keeps the previous list when the host does not answer', async () => {
    projectsStore.set([ALPHA]);
    activeWorkspaceStore.set(ALPHA);
    vi.spyOn(desktopBridge, 'sendIpc').mockResolvedValue(null);

    await loadProjects();

    expect(projectsStore.get().map((project) => project.id)).toEqual(['alpha']);
    expect(activeWorkspaceStore.get()?.id).toBe('alpha');
  });

  it('clears the selection when the operator list becomes empty', async () => {
    projectsStore.set([ALPHA]);
    activeWorkspaceStore.set(ALPHA);
    vi.spyOn(desktopBridge, 'sendIpc').mockResolvedValue([]);

    await loadProjects();

    expect(projectsStore.get()).toEqual([]);
    expect(activeWorkspaceStore.get()).toBeNull();
  });

  it('never falls back to a seed when the call fails', async () => {
    vi.spyOn(desktopBridge, 'sendIpc').mockRejectedValue(new Error('host unavailable'));

    await loadProjects();

    expect(projectsStore.get()).toEqual([]);
    expect(activeWorkspaceStore.get()).toBeNull();
  });
});
