import fs from 'node:fs';
import path from 'node:path';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';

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
  readonly action: 'forge_skill' | 'forge_plugin';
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
        enum: ['inspect', 'forge_skill', 'forge_plugin', 'rollback', 'history'],
        description:
          'Operation: "inspect" lists real workspace skills/plugins/meta-tools; "forge_skill" creates or updates skills/<slug>/SKILL.md; "forge_plugin" creates or updates plugins/<slug>/plugin.json; "rollback" atomically reverts a receiptId (or latest); "history" lists recorded forge receipts.',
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
        enum: ['titlebar-right', 'studio-toolbar', 'browser-toolbar', 'ide-statusbar', 'sidebar-footer'],
        description: 'Optional Desktop PluginSlot target for forge_plugin.',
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
        case 'forge_skill':
          return JSON.stringify(this.handleForgeSkill(args), null, 2);
        case 'forge_plugin':
          return JSON.stringify(this.handleForgePlugin(args), null, 2);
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
      ],
      receiptCount: this.receipts.length,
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
    const slot = typeof args.slot === 'string' ? args.slot.trim() : undefined;

    const pluginDir = this.resolveContainedPath('plugins', slug);
    const manifestFile = path.join(pluginDir, 'plugin.json');
    const backup = this.captureBackup(manifestFile);

    const manifest = {
      id: slug,
      name: slug,
      version: '1.0.0',
      description,
      ...(slot ? { desktopSlot: slot } : {}),
      createdBy: 'zavorth_forge',
    };

    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    const receipt = this.recordReceipt('forge_plugin', slug, [backup]);
    return {
      ok: true,
      receiptId: receipt.receiptId,
      manifestPath: path.relative(this.projectRoot, manifestFile).replace(/\\/g, '/'),
      updatedExisting: backup.existed,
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
    for (const backup of receipt.backups) {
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

    this.receipts.splice(idx, 1);
    return {
      ok: true,
      rolledBackReceiptId: receipt.receiptId,
      targetName: receipt.targetName,
    };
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
