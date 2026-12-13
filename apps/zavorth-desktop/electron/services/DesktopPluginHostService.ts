import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  DesktopPluginProfilePayload,
  DiscoveredDesktopPlugin,
  DiscoveredDesktopPluginSlot,
  DiscoveredDesktopPluginTab,
} from '../../src/core/contracts/IpcContracts';

const SAFE_MOD_ID = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const VALID_SLOTS = new Set([
  'titlebar-right',
  'studio-toolbar',
  'browser-toolbar',
  'ide-statusbar',
  'sidebar-footer',
  'sidebar-nav',
]);
const MANIFEST_FILENAMES = ['zavorth.plugin.json', 'plugin.json', 'manifest.json'] as const;
const MAX_HTML_BYTES = 256 * 1024;

function isContainedRealPath(rootDir: string, targetPath: string): boolean {
  try {
    const normalize = (value: string) => (process.platform === 'win32' ? value.toLowerCase() : value);
    const rootReal = normalize(fs.realpathSync(rootDir));
    const targetReal = normalize(fs.realpathSync(targetPath));
    return targetReal === rootReal || targetReal.startsWith(`${rootReal}${path.sep}`);
  } catch {
    return false;
  }
}

function readContainedHtml(pluginDir: string, relativeEntry?: string): string | undefined {
  if (!relativeEntry || typeof relativeEntry !== 'string') return undefined;
  const trimmed = relativeEntry.trim();
  if (!trimmed || path.isAbsolute(trimmed)) return undefined;
  const segments = trimmed.split(/[\\/]+/);
  if (segments.includes('..')) return undefined;
  const resolvedRoot = path.resolve(pluginDir);
  const resolvedFile = path.resolve(resolvedRoot, trimmed);
  if (resolvedFile !== resolvedRoot && !resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) {
    return undefined;
  }
  if (!fs.existsSync(resolvedFile)) return undefined;
  try {
    const lstat = fs.lstatSync(resolvedFile);
    if (lstat.isSymbolicLink() && !isContainedRealPath(resolvedRoot, resolvedFile)) {
      return undefined;
    }
    if (!isContainedRealPath(resolvedRoot, resolvedFile)) {
      return undefined;
    }
    const stat = fs.statSync(resolvedFile);
    if (!stat.isFile() || stat.size > MAX_HTML_BYTES) return undefined;
    return fs.readFileSync(resolvedFile, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * Reads the active declarative ThemeMod written by the backend `ThemeModSubsystem`
 * (`~/.zavorth/dev-mods/active.json` -> `<activeModId>.json`).
 */
export function readActiveBackendThemeMod(
  modsDir = path.join(os.homedir(), '.zavorth', 'dev-mods'),
): Record<string, unknown> | null {
  try {
    const pointerPath = path.join(modsDir, 'active.json');
    if (!fs.existsSync(pointerPath)) return null;
    const pointer = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as {
      activeModId?: string | null;
    };
    const modId = typeof pointer.activeModId === 'string' ? pointer.activeModId.trim() : '';
    if (!modId || !SAFE_MOD_ID.test(modId)) return null;
    const modFile = path.join(modsDir, `${modId}.json`);
    if (!fs.existsSync(modFile)) return null;
    const parsed = JSON.parse(fs.readFileSync(modFile, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Discovers desktop-capable plugins across workspace and user plugin roots
 * (`<workspaceRoot>/plugins`, `~/.zavorth/desktop-plugins`, `~/.zavorth/plugins`).
 * Reads unified `zavorth.plugin.json`, legacy Forge `plugin.json`, and `manifest.json`.
 */
export function discoverDesktopPluginsFromDisk(
  searchRoots: readonly string[],
): readonly DiscoveredDesktopPlugin[] {
  const seenIds = new Set<string>();
  const discovered: DiscoveredDesktopPlugin[] = [];

  for (const rootDir of searchRoots) {
    if (!rootDir || !fs.existsSync(rootDir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(rootDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const pluginDir = path.join(rootDir, entry.name);
      if (!isContainedRealPath(rootDir, pluginDir)) continue;
      const manifestPath = MANIFEST_FILENAMES.map((name) => path.join(pluginDir, name)).find((p) =>
        fs.existsSync(p),
      );
      if (!manifestPath || !isContainedRealPath(pluginDir, manifestPath)) continue;

      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
        const id =
          typeof raw.id === 'string' && raw.id.trim()
            ? raw.id.trim()
            : typeof raw.name === 'string' && raw.name.trim()
              ? raw.name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-')
              : entry.name;
        if (!id || seenIds.has(id)) continue;

        const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
        const description = typeof raw.description === 'string' ? raw.description : '';
        const version = typeof raw.version === 'string' ? raw.version : '1.0.0';
        const permissions = Array.isArray(raw.permissions)
          ? raw.permissions.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          : [];

        const desktopObj =
          raw.desktop && typeof raw.desktop === 'object' && !Array.isArray(raw.desktop)
            ? (raw.desktop as Record<string, unknown>)
            : null;
        const defaultHtmlEntry =
          typeof desktopObj?.htmlEntry === 'string' ? desktopObj.htmlEntry : undefined;

        const slots: DiscoveredDesktopPluginSlot[] = [];
        const rawSlots = Array.isArray(desktopObj?.slots) ? desktopObj.slots : [];
        for (const item of rawSlots) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const slotName = typeof rec.slot === 'string' ? rec.slot.trim() : '';
          if (!VALID_SLOTS.has(slotName)) continue;
          const slotId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `${id}:${slotName}`;
          slots.push({
            id: slotId,
            slot: slotName as DiscoveredDesktopPluginSlot['slot'],
            label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : name,
            order: typeof rec.order === 'number' ? rec.order : undefined,
            htmlContent: readContainedHtml(
              pluginDir,
              typeof rec.htmlEntry === 'string' ? rec.htmlEntry : defaultHtmlEntry,
            ),
          });
        }

        // Legacy Forge `desktopSlot` compatibility
        if (slots.length === 0 && typeof raw.desktopSlot === 'string' && VALID_SLOTS.has(raw.desktopSlot.trim())) {
          const slotName = raw.desktopSlot.trim() as DiscoveredDesktopPluginSlot['slot'];
          slots.push({
            id: `${id}:${slotName}`,
            slot: slotName,
            label: name,
            htmlContent: readContainedHtml(pluginDir, defaultHtmlEntry),
          });
        }

        const tabs: DiscoveredDesktopPluginTab[] = [];
        const rawTabs = Array.isArray(desktopObj?.tabs) ? desktopObj.tabs : [];
        for (const item of rawTabs) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const tabId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `${id}:tab`;
          const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : name;
          tabs.push({
            id: tabId,
            title,
            order: typeof rec.order === 'number' ? rec.order : undefined,
            htmlContent: readContainedHtml(
              pluginDir,
              typeof rec.htmlEntry === 'string' ? rec.htmlEntry : defaultHtmlEntry,
            ),
          });
        }

        if (slots.length === 0 && tabs.length === 0) continue;

        seenIds.add(id);
        discovered.push({
          id,
          name,
          version,
          description,
          permissions,
          pluginDir,
          manifestPath,
          slots,
          tabs,
        });
      } catch {
        // Ignore malformed plugin manifests without impacting healthy plugins.
      }
    }
  }

  return discovered;
}

/**
 * Watches a set of directories with a debounced callback so agent-authored plugins
 * or ThemeMod updates trigger instant Desktop hot-reload without filesystem thrashing.
 */
export function watchDirectoriesDebounced(
  dirs: readonly string[],
  onChange: () => void,
  debounceMs = 250,
): () => void {
  const watchers: fs.FSWatcher[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      try {
        onChange();
      } catch {
        // Isolate watcher callback errors.
      }
    }, debounceMs);
  };

  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      const watcher = fs.watch(dir, { recursive: process.platform === 'win32' || process.platform === 'darwin' }, () => {
        schedule();
      });
      watcher.on('error', () => {
        // Ignore transient OS watch errors.
      });
      watchers.push(watcher);
    } catch {
      // Directory may not support watching; skip gracefully.
    }
  }

  return () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore close errors.
      }
    }
  };
}

export function readDesktopPluginProfile(
  profilePath = path.join(os.homedir(), '.zavorth', 'desktop-plugin-profile.json'),
): DesktopPluginProfilePayload {
  try {
    if (!fs.existsSync(profilePath)) {
      return {
        schemaVersion: 'zavorth.desktop-profile/1',
        disabledPluginIds: [],
        updatedAt: new Date().toISOString(),
      };
    }
    const raw = JSON.parse(fs.readFileSync(profilePath, 'utf8')) as Partial<DesktopPluginProfilePayload>;
    const disabled = Array.isArray(raw.disabledPluginIds)
      ? raw.disabledPluginIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    return {
      schemaVersion: 'zavorth.desktop-profile/1',
      disabledPluginIds: Array.from(new Set(disabled)).sort(),
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    };
  } catch {
    return {
      schemaVersion: 'zavorth.desktop-profile/1',
      disabledPluginIds: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

export function writeDesktopPluginProfile(
  pluginId: string,
  enabled: boolean,
  profilePath = path.join(os.homedir(), '.zavorth', 'desktop-plugin-profile.json'),
): DesktopPluginProfilePayload {
  const current = readDesktopPluginProfile(profilePath);
  const disabledSet = new Set(current.disabledPluginIds);
  const normalizedId = pluginId.trim();
  if (normalizedId) {
    if (enabled) disabledSet.delete(normalizedId);
    else disabledSet.add(normalizedId);
  }
  const next: DesktopPluginProfilePayload = {
    schemaVersion: 'zavorth.desktop-profile/1',
    disabledPluginIds: Array.from(disabledSet).sort(),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  fs.writeFileSync(profilePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

export interface LocalBackendKernelPluginEntry {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly state: 'active' | 'parked' | 'disabled' | 'failed';
  readonly providedServices: readonly string[];
}

export interface LocalBackendKernelSnapshot {
  readonly totalPlugins: number;
  readonly activeCount: number;
  readonly plugins: readonly LocalBackendKernelPluginEntry[];
}

const CORE_BACKEND_PLUGIN_CATALOG: readonly Omit<LocalBackendKernelPluginEntry, 'state'>[] = [
  { id: 'zavorth.core.providers', name: 'Zavorth Core Providers & LLM Runtime', version: '1.0.0', providedServices: ['llm.runtime', 'providers.registry'] },
  { id: 'zavorth.core.sessions', name: 'Zavorth Core Sessions & Persistence', version: '1.0.0', providedServices: ['sessions.store'] },
  { id: 'zavorth.core.memory', name: 'Zavorth Core Memory & Context Compaction', version: '1.0.0', providedServices: ['memory.manager', 'context.compaction'] },
  { id: 'zavorth.core.autonomy', name: 'Zavorth Core Autonomy & Cron Scheduler', version: '1.0.0', providedServices: ['scheduler.cron', 'autonomy.engine'] },
  { id: 'zavorth.core.orchestration', name: 'Zavorth Core Swarm & Subagent Orchestration', version: '1.0.0', providedServices: ['orchestration.swarm', 'orchestration.subagents'] },
  { id: 'zavorth.core.creator', name: 'Zavorth Forge Creator Mode', version: '1.0.0', providedServices: ['creator.preset', 'creator.promptBuilder'] },
];

export function readBackendPluginProfile(
  profilePath = path.join(os.homedir(), '.zavorth', 'backend-plugin-profile.json'),
): DesktopPluginProfilePayload {
  return readDesktopPluginProfile(profilePath);
}

export function writeBackendPluginProfile(
  pluginId: string,
  enabled: boolean,
  profilePath = path.join(os.homedir(), '.zavorth', 'backend-plugin-profile.json'),
): DesktopPluginProfilePayload {
  return writeDesktopPluginProfile(pluginId, enabled, profilePath);
}

export function buildLocalBackendKernelSnapshot(
  searchRoots: readonly string[],
  profilePath = path.join(os.homedir(), '.zavorth', 'backend-plugin-profile.json'),
): LocalBackendKernelSnapshot {
  const profile = readBackendPluginProfile(profilePath);
  const disabledSet = new Set(profile.disabledPluginIds);

  const coreEntries: LocalBackendKernelPluginEntry[] = CORE_BACKEND_PLUGIN_CATALOG.map((item) => ({
    ...item,
    state: disabledSet.has(item.id) ? 'disabled' : 'active',
  }));

  const diskPlugins = discoverDesktopPluginsFromDisk(searchRoots).map(
    (plugin): LocalBackendKernelPluginEntry => {
      const kernelId = `zavorth.disk.${plugin.id}`;
      return {
        id: kernelId,
        name: plugin.name,
        version: plugin.version,
        state: disabledSet.has(kernelId) ? 'disabled' : 'active',
        providedServices: [`disk.manifest.${plugin.id}`],
      };
    },
  );

  const plugins = [...coreEntries, ...diskPlugins];
  return {
    totalPlugins: plugins.length,
    activeCount: plugins.filter((item) => item.state === 'active').length,
    plugins,
  };
}
