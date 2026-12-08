import fs from 'node:fs';
import path from 'node:path';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  ZAVORTH_DESKTOP_SLOT_NAMES,
  ZAVORTH_PLUGIN_SCHEMA_VERSION,
  parseUnifiedPluginManifest,
  type ZavorthDesktopSlotName,
} from '../plugins/ZavorthPluginManifestContract.js';
import { getSharedZavorthPluginKernel } from '../plugins/ZavorthPluginKernel.js';
import {
  findPluginManifestFile,
  validatePluginBundleDirectory,
} from '../plugins/PluginBundleValidator.js';
import {
  ZAVORTH_CREATOR_SDK_CAPABILITIES,
  getCreatorPresetDescriptor,
} from '../plugins/ZavorthCreatorPreset.js';

export interface ZavorthForgeToolOptions {
  readonly projectRoot?: string;
}

interface ForgeFileBackup {
  readonly filePath: string;
  readonly existed: boolean;
  readonly previousContent: string | null;
}

interface ForgeOperationReceipt {
  readonly receiptId: string;
  readonly action: 'forge_skill' | 'forge_plugin' | 'edit_plugin';
  readonly targetName: string;
  readonly createdAt: string;
  readonly backups: readonly ForgeFileBackup[];
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,48}$/;
const MAX_RECEIPTS = 25;

function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value.trim());
}

function readRequiredString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Field "${fieldName}" must be a non-empty string.`);
  }
  return value.trim();
}

function listDirectoryNames(dirPath: string): readonly string[] {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/**
 * ZavorthForgeTool — Native self-authoring Meta-Tool that allows the agent
 * to inspect workspace capabilities, forge real local skills (`skills/<slug>/SKILL.md`)
 * and plugin manifests (`plugins/<slug>/plugin.json`), and atomically roll back changes.
 */
export class ZavorthForgeTool extends BaseTool {
  public readonly name = 'zavorth_forge';
  public readonly description =
    'Self-authoring Meta-Tool for Zavorth Forge: inspect installed workspace skills, plugins, and Desktop PluginSlots; scaffold or update real local skills and plugin manifests on disk with automatic backup receipts; and atomically roll back forged changes.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['inspect', 'inspect_plugin', 'forge_skill', 'forge_plugin', 'edit_plugin', 'rollback', 'history'],
        description:
          'Operation: "inspect" lists real workspace skills/plugins/SDK capabilities; "inspect_plugin" returns manifest, uiHtml, and static validation for one plugin; "forge_skill" creates or updates skills/<slug>/SKILL.md; "forge_plugin" creates or updates plugins/<slug>/zavorth.plugin.json; "edit_plugin" patches an existing plugin with full backup/rollback; "rollback" atomically reverts a receiptId (or latest); "history" lists recorded forge receipts.',
      },
      slug: {
        type: 'string',
        description: 'Lowercase kebab-case identifier (e.g. "release-guard", "custom-status-slot").',
      },
      description: {
        type: 'string',
        description: 'Concise description of what the forged skill or plugin does.',
      },
      instructions: {
        type: 'string',
        description: 'Markdown instructions body for forge_skill.',
      },
      slot: {
        type: 'string',
        enum: ['titlebar-right', 'studio-toolbar', 'browser-toolbar', 'ide-statusbar', 'sidebar-footer', 'sidebar-nav'],
        description: 'Optional Desktop PluginSlot target for forge_plugin.',
      },
      tabTitle: {
        type: 'string',
        description: 'Optional custom Desktop tab title for forge_plugin (mounts a live custom surface tab in Desktop).',
      },
      uiHtml: {
        type: 'string',
        description: 'Optional sandboxed HTML/CSS/JS document written to ui.html for live Desktop rendering.',
      },
      permissions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional plugin permissions allowlist (e.g. ["theme.read", "ui.toast", "storage"]).',
      },
      receiptId: {
        type: 'string',
        description: 'Optional receipt identifier for action=rollback (defaults to latest).',
      },
    },
    required: ['action'],
  };

  private readonly projectRoot: string;
  private receipts: ForgeOperationReceipt[] = [];

  constructor(options: ZavorthForgeToolOptions = {}) {
    super();
    this.projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    try {
      switch (action) {
        case 'inspect':
          return JSON.stringify(this.handleInspect(), null, 2);
        case 'inspect_plugin':
          return JSON.stringify(this.handleInspectPlugin(args), null, 2);
        case 'forge_skill':
          return JSON.stringify(this.handleForgeSkill(args), null, 2);
        case 'forge_plugin':
          return JSON.stringify(this.handleForgePlugin(args), null, 2);
        case 'edit_plugin':
          return JSON.stringify(this.handleEditPlugin(args), null, 2);
        case 'rollback':
          return JSON.stringify(this.handleRollback(args), null, 2);
        case 'history':
          return JSON.stringify({ ok: true, receipts: this.receipts }, null, 2);
        default:
          return JSON.stringify({
            ok: false,
            error: `Unsupported zavorth_forge action "${action}".`,
          });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ ok: false, error: message });
    }
  }

  private handleInspect(): Record<string, unknown> {
    const skillsDir = path.join(this.projectRoot, 'skills');
    const pluginsDir = path.join(this.projectRoot, 'plugins');
    return {
      ok: true,
      projectRoot: this.projectRoot,
      skills: listDirectoryNames(skillsDir),
      plugins: listDirectoryNames(pluginsDir),
      connectedMetaTools: ['selfmod', 'system_config', 'knowledge_recall', 'zavorth_self_repair'],
      desktopPluginSlots: [
        'titlebar-right',
        'studio-toolbar',
        'browser-toolbar',
        'ide-statusbar',
        'sidebar-footer',
        'sidebar-nav',
      ],
      pluginKernel: getSharedZavorthPluginKernel().snapshot(),
      sdkCapabilities: ZAVORTH_CREATOR_SDK_CAPABILITIES,
      creatorPreset: getCreatorPresetDescriptor(),
      receiptCount: this.receipts.length,
    };
  }

  private handleInspectPlugin(args: Record<string, unknown>): Record<string, unknown> {
    if (!isValidSlug(args.slug)) {
      throw new Error('Field "slug" must match /^[a-z0-9][a-z0-9-]{1,48}$/.');
    }
    const slug = args.slug.trim();
    const pluginDir = this.resolveContainedPath('plugins', slug);
    const validation = validatePluginBundleDirectory(pluginDir);
    const htmlEntry = validation.manifest?.desktop?.htmlEntry ?? 'ui.html';
    const htmlPath = path.join(pluginDir, htmlEntry);
    const uiHtml =
      validation.valid && fs.existsSync(htmlPath) && fs.statSync(htmlPath).isFile()
        ? fs.readFileSync(htmlPath, 'utf8')
        : null;

    return {
      ok: true,
      slug,
      pluginDir: path.relative(this.projectRoot, pluginDir).replace(/\\/g, '/'),
      validation,
      manifest: validation.manifest ?? null,
      uiHtml,
    };
  }

  private handleForgeSkill(args: Record<string, unknown>): Record<string, unknown> {
    if (!isValidSlug(args.slug)) {
      throw new Error('Field "slug" must match /^[a-z0-9][a-z0-9-]{1,48}$/.');
    }
    const slug = args.slug.trim();
    const description = readRequiredString(args.description, 'description');
    const instructions = readRequiredString(args.instructions, 'instructions');

    const skillDir = this.resolveContainedPath('skills', slug);
    const skillFile = path.join(skillDir, 'SKILL.md');
    const backup = this.captureBackup(skillFile);

    const content = [
      '---',
      `name: ${slug}`,
      `description: ${description}`,
      '---',
      '',
      instructions,
      '',
    ].join('\n');

    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(skillFile, content, 'utf8');

    const receipt = this.recordReceipt('forge_skill', slug, [backup]);
    return {
      ok: true,
      receiptId: receipt.receiptId,
      skillPath: path.relative(this.projectRoot, skillFile).replace(/\\/g, '/'),
      updatedExisting: backup.existed,
    };
  }

  private handleForgePlugin(args: Record<string, unknown>): Record<string, unknown> {
    if (!isValidSlug(args.slug)) {
      throw new Error('Field "slug" must match /^[a-z0-9][a-z0-9-]{1,48}$/.');
    }
    const slug = args.slug.trim();
    const description = readRequiredString(args.description, 'description');
    const rawSlot = typeof args.slot === 'string' ? args.slot.trim() : undefined;
    const slot =
      rawSlot && (ZAVORTH_DESKTOP_SLOT_NAMES as readonly string[]).includes(rawSlot)
        ? (rawSlot as ZavorthDesktopSlotName)
        : undefined;
    const tabTitle = typeof args.tabTitle === 'string' && args.tabTitle.trim() ? args.tabTitle.trim() : undefined;
    const uiHtml = typeof args.uiHtml === 'string' && args.uiHtml.trim() ? args.uiHtml : undefined;
    const permissions = Array.isArray(args.permissions)
      ? args.permissions
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
      : [];

    const pluginDir = this.resolveContainedPath('plugins', slug);
    const manifestFile = path.join(pluginDir, 'zavorth.plugin.json');
    const backups: ForgeFileBackup[] = [this.captureBackup(manifestFile)];

    const uiEntryFile = uiHtml ? path.join(pluginDir, 'ui.html') : null;
    if (uiEntryFile) {
      backups.push(this.captureBackup(uiEntryFile));
    }

    const capabilities: string[] = [];
    if (slot) capabilities.push('ui.slot');
    if (tabTitle) capabilities.push('ui.tab');

    const manifest = {
      schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
      id: slug,
      name: tabTitle || slug,
      version: '1.0.0',
      description,
      kind: 'desktop-ui',
      capabilities,
      permissions,
      desktop: {
        ...(uiHtml ? { htmlEntry: 'ui.html' } : {}),
        isolation: 'iframe' as const,
        slots: slot
          ? [{ id: `${slug}:${slot}`, slot, label: tabTitle || slug, ...(uiHtml ? { htmlEntry: 'ui.html' } : {}) }]
          : [],
        tabs: tabTitle
          ? [{ id: `${slug}:tab`, title: tabTitle, ...(uiHtml ? { htmlEntry: 'ui.html' } : {}), isolation: 'iframe' as const }]
          : [],
      },
      createdBy: 'zavorth_forge',
    };

    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    if (uiEntryFile && uiHtml) {
      fs.writeFileSync(uiEntryFile, uiHtml, 'utf8');
    }

    const validation = validatePluginBundleDirectory(pluginDir);
    if (!validation.valid) {
      this.restoreBackups(backups);
      throw new Error(
        `Plugin bundle validation failed: ${validation.issues.map((issue) => issue.message).join('; ')}`
      );
    }

    const parsedManifest = validation.manifest ?? parseUnifiedPluginManifest(manifest);
    if (parsedManifest) {
      getSharedZavorthPluginKernel().register({
        id: `zavorth.plugin.${slug}`,
        name: parsedManifest.name,
        version: parsedManifest.version,
        permissions: ['service.provide', ...parsedManifest.permissions],
        apply: (ctx) => {
          ctx.provide(`plugin.manifest.${slug}`, parsedManifest);
        },
      });
    }

    const receipt = this.recordReceipt('forge_plugin', slug, backups);
    return {
      ok: true,
      receiptId: receipt.receiptId,
      manifestPath: path.relative(this.projectRoot, manifestFile).replace(/\\/g, '/'),
      ...(uiEntryFile ? { uiEntryPath: path.relative(this.projectRoot, uiEntryFile).replace(/\\/g, '/') } : {}),
      updatedExisting: backups[0]!.existed,
      validation,
    };
  }

  private handleEditPlugin(args: Record<string, unknown>): Record<string, unknown> {
    if (!isValidSlug(args.slug)) {
      throw new Error('Field "slug" must match /^[a-z0-9][a-z0-9-]{1,48}$/.');
    }
    const slug = args.slug.trim();
    const pluginDir = this.resolveContainedPath('plugins', slug);
    const existingManifestPath = findPluginManifestFile(pluginDir);
    if (!existingManifestPath) {
      throw new Error(`Plugin "${slug}" does not exist under plugins/${slug}.`);
    }

    const rawExisting = JSON.parse(fs.readFileSync(existingManifestPath, 'utf8')) as unknown;
    const existing = parseUnifiedPluginManifest(rawExisting);
    if (!existing) {
      throw new Error(`Existing manifest for plugin "${slug}" is invalid.`);
    }

    const description =
      typeof args.description === 'string' && args.description.trim()
        ? args.description.trim()
        : existing.description;

    const permissions = Array.isArray(args.permissions)
      ? args.permissions
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
      : [...existing.permissions];

    const rawSlot = typeof args.slot === 'string' ? args.slot.trim() : undefined;
    const slot =
      rawSlot && (ZAVORTH_DESKTOP_SLOT_NAMES as readonly string[]).includes(rawSlot)
        ? (rawSlot as ZavorthDesktopSlotName)
        : undefined;

    const tabTitle =
      typeof args.tabTitle === 'string' && args.tabTitle.trim() ? args.tabTitle.trim() : undefined;
    const uiHtml = typeof args.uiHtml === 'string' && args.uiHtml.trim() ? args.uiHtml : undefined;

    const existingHtmlRel = existing.desktop?.htmlEntry ?? 'ui.html';
    const uiEntryFile = uiHtml ? path.join(pluginDir, existingHtmlRel) : null;

    const backups: ForgeFileBackup[] = [this.captureBackup(existingManifestPath)];
    if (uiEntryFile) {
      backups.push(this.captureBackup(uiEntryFile));
    }

    const nextHtmlRel = uiHtml ? existingHtmlRel : existing.desktop?.htmlEntry;
    const nextSlots = slot
      ? [{ id: `${slug}:${slot}`, slot, label: tabTitle || existing.name, ...(nextHtmlRel ? { htmlEntry: nextHtmlRel } : {}) }]
      : existing.desktop?.slots ?? [];
    const nextTabs = tabTitle
      ? [{ id: `${slug}:tab`, title: tabTitle, ...(nextHtmlRel ? { htmlEntry: nextHtmlRel } : {}), isolation: 'iframe' as const }]
      : existing.desktop?.tabs ?? [];

    const nextCapabilities = new Set(existing.capabilities);
    if (nextSlots.length > 0) nextCapabilities.add('ui.slot');
    if (nextTabs.length > 0) nextCapabilities.add('ui.tab');

    const updatedManifest = {
      ...existing,
      schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
      name: tabTitle || existing.name,
      description,
      capabilities: [...nextCapabilities],
      permissions,
      desktop: {
        isolation: existing.desktop?.isolation ?? ('iframe' as const),
        ...(existing.desktop?.entry ? { entry: existing.desktop.entry } : {}),
        ...(nextHtmlRel ? { htmlEntry: nextHtmlRel } : {}),
        slots: nextSlots,
        tabs: nextTabs,
      },
    };

    fs.writeFileSync(existingManifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`, 'utf8');
    if (uiEntryFile && uiHtml) {
      fs.writeFileSync(uiEntryFile, uiHtml, 'utf8');
    }

    const validation = validatePluginBundleDirectory(pluginDir);
    if (!validation.valid) {
      this.restoreBackups(backups);
      throw new Error(
        `Plugin bundle validation failed: ${validation.issues.map((issue) => issue.message).join('; ')}`
      );
    }

    const parsedManifest = validation.manifest ?? parseUnifiedPluginManifest(updatedManifest);
    if (parsedManifest) {
      const kernel = getSharedZavorthPluginKernel();
      kernel.unregister(`zavorth.plugin.${slug}`);
      kernel.register({
        id: `zavorth.plugin.${slug}`,
        name: parsedManifest.name,
        version: parsedManifest.version,
        permissions: ['service.provide', ...parsedManifest.permissions],
        apply: (ctx) => {
          ctx.provide(`plugin.manifest.${slug}`, parsedManifest);
        },
      });
    }

    const receipt = this.recordReceipt('edit_plugin', slug, backups);
    return {
      ok: true,
      receiptId: receipt.receiptId,
      manifestPath: path.relative(this.projectRoot, existingManifestPath).replace(/\\/g, '/'),
      ...(uiEntryFile ? { uiEntryPath: path.relative(this.projectRoot, uiEntryFile).replace(/\\/g, '/') } : {}),
      updatedExisting: true,
      validation,
    };
  }

  private handleRollback(args: Record<string, unknown>): Record<string, unknown> {
    if (this.receipts.length === 0) {
      return { ok: false, error: 'NO_RECEIPT_AVAILABLE' };
    }
    const requestedId = typeof args.receiptId === 'string' ? args.receiptId.trim() : '';
    const idx = requestedId
      ? this.receipts.findIndex((r) => r.receiptId === requestedId)
      : 0;
    if (idx < 0) {
      return { ok: false, error: `Receipt "${requestedId}" not found.` };
    }

    const receipt = this.receipts[idx]!;
    this.restoreBackups(receipt.backups);

    if (receipt.action === 'forge_plugin') {
      getSharedZavorthPluginKernel().unregister(`zavorth.plugin.${receipt.targetName}`);
    } else if (receipt.action === 'edit_plugin') {
      const kernel = getSharedZavorthPluginKernel();
      kernel.unregister(`zavorth.plugin.${receipt.targetName}`);
      const pluginDir = this.resolveContainedPath('plugins', receipt.targetName);
      const validation = validatePluginBundleDirectory(pluginDir);
      if (validation.valid && validation.manifest) {
        const restoredManifest = validation.manifest;
        kernel.register({
          id: `zavorth.plugin.${receipt.targetName}`,
          name: restoredManifest.name,
          version: restoredManifest.version,
          permissions: ['service.provide', ...restoredManifest.permissions],
          apply: (ctx) => {
            ctx.provide(`plugin.manifest.${receipt.targetName}`, restoredManifest);
          },
        });
      }
    }
    this.receipts.splice(idx, 1);
    return {
      ok: true,
      rolledBackReceiptId: receipt.receiptId,
      targetName: receipt.targetName,
    };
  }

  private restoreBackups(backups: readonly ForgeFileBackup[]): void {
    for (const backup of backups) {
      if (backup.existed && backup.previousContent !== null) {
        fs.mkdirSync(path.dirname(backup.filePath), { recursive: true });
        fs.writeFileSync(backup.filePath, backup.previousContent, 'utf8');
      } else if (fs.existsSync(backup.filePath)) {
        fs.unlinkSync(backup.filePath);
        const parentDir = path.dirname(backup.filePath);
        if (fs.existsSync(parentDir) && fs.readdirSync(parentDir).length === 0) {
          fs.rmdirSync(parentDir);
        }
      }
    }
  }

  private resolveContainedPath(rootSegment: 'skills' | 'plugins', slug: string): string {
    const baseDir = path.resolve(this.projectRoot, rootSegment);
    const resolved = path.resolve(baseDir, slug);
    if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
      throw new Error('Resolved Forge path escapes workspace boundary.');
    }
    return resolved;
  }

  private captureBackup(filePath: string): ForgeFileBackup {
    if (fs.existsSync(filePath)) {
      return {
        filePath,
        existed: true,
        previousContent: fs.readFileSync(filePath, 'utf8'),
      };
    }
    return {
      filePath,
      existed: false,
      previousContent: null,
    };
  }

  private recordReceipt(
    action: ForgeOperationReceipt['action'],
    targetName: string,
    backups: readonly ForgeFileBackup[],
  ): ForgeOperationReceipt {
    const receipt: ForgeOperationReceipt = {
      receiptId: `forge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      targetName,
      createdAt: new Date().toISOString(),
      backups,
    };
    this.receipts = [receipt, ...this.receipts].slice(0, MAX_RECEIPTS);
    return receipt;
  }
}
