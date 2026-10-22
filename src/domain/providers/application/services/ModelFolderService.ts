import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface ModelFolder {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
  readonly color?: string;
  readonly modelIds: readonly string[];
  readonly order: number;
  readonly isDefault?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateModelFolderInput {
  readonly id?: string;
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
  readonly color?: string;
  readonly modelIds?: readonly string[];
  readonly order?: number;
  readonly isDefault?: boolean;
}

export interface UpdateModelFolderInput {
  readonly name?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly color?: string;
  readonly modelIds?: readonly string[];
  readonly order?: number;
}

export interface ModelFolderServiceOptions {
  readonly persistencePath?: string;
  readonly initialFolders?: readonly ModelFolder[];
}

export class ModelFolderService {
  private readonly persistencePath: string;
  private folders: Map<string, ModelFolder> = new Map();

  private static readonly DEFAULT_SMART_FOLDERS: readonly ModelFolder[] = [
    {
      id: 'fast-editing',
      name: 'Fast & Coding',
      description: 'Ultra-low latency models for fast code edits and quick turns',
      icon: 'zap',
      color: 'amber',
      modelIds: ['claude-3-5-haiku', 'gpt-4o-mini', 'gemini-2.0-flash', 'deepseek-chat'],
      order: 1,
      isDefault: true,
      createdAt: '2026-10-22T00:00:00.000Z',
      updatedAt: '2026-10-22T00:00:00.000Z'
    },
    {
      id: 'deep-reasoning',
      name: 'Deep Reasoning',
      description: 'High-capability reasoning models for architectural analysis and heavy thinking',
      icon: 'flame',
      color: 'indigo',
      modelIds: ['deepseek-r1', 'o1', 'o3-mini', 'claude-3-7-sonnet'],
      order: 2,
      isDefault: true,
      createdAt: '2026-10-22T00:00:00.000Z',
      updatedAt: '2026-10-22T00:00:00.000Z'
    },
    {
      id: 'local-offline',
      name: 'Local & Offline',
      description: 'Zero-cost offline models running privately on Ollama or LM Studio',
      icon: 'server',
      color: 'emerald',
      modelIds: ['ollama/llama-3.3', 'ollama/deepseek-r1', 'lmstudio/qwen-2.5'],
      order: 3,
      isDefault: true,
      createdAt: '2026-10-22T00:00:00.000Z',
      updatedAt: '2026-10-22T00:00:00.000Z'
    },
    {
      id: 'general-assistants',
      name: 'General Assistants',
      description: 'Versatile foundation models for comprehensive agentic workflows',
      icon: 'sparkle',
      color: 'sky',
      modelIds: ['gpt-4o', 'claude-3-5-sonnet', 'gemini-2.5-pro'],
      order: 4,
      isDefault: true,
      createdAt: '2026-10-22T00:00:00.000Z',
      updatedAt: '2026-10-22T00:00:00.000Z'
    }
  ];

  constructor(options?: ModelFolderServiceOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'model-folders.json');

    if (options?.initialFolders && options.initialFolders.length > 0) {
      for (const f of options.initialFolders) {
        this.folders.set(f.id, { ...f });
      }
    } else {
      this.loadPersistedState();
    }

    if (this.folders.size === 0) {
      this.populateDefaultSmartFolders();
    }
  }

  private populateDefaultSmartFolders(): void {
    for (const f of ModelFolderService.DEFAULT_SMART_FOLDERS) {
      this.folders.set(f.id, { ...f });
    }
    this.savePersistedState();
  }

  private loadPersistedState(): void {
    try {
      if (fs.existsSync(this.persistencePath)) {
        const raw = fs.readFileSync(this.persistencePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string') {
              this.folders.set(item.id, {
                id: item.id,
                name: item.name,
                description: item.description,
                icon: item.icon ?? 'folder',
                color: item.color ?? 'emerald',
                modelIds: Array.isArray(item.modelIds) ? item.modelIds : [],
                order: typeof item.order === 'number' ? item.order : 0,
                isDefault: Boolean(item.isDefault),
                createdAt: item.createdAt || new Date().toISOString(),
                updatedAt: item.updatedAt || new Date().toISOString()
              });
            }
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[ModelFolderService] Failed to load persisted state', {
        path: this.persistencePath,
        error: asErrorLike(err).message
      });
    }
  }

  private savePersistedState(): void {
    try {
      const dir = path.dirname(this.persistencePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = Array.from(this.folders.values());
      fs.writeFileSync(this.persistencePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err: unknown) {
      logger.warn('[ModelFolderService] Failed to save state to disk', {
        path: this.persistencePath,
        error: asErrorLike(err).message
      });
    }
  }

  public listFolders(): ModelFolder[] {
    return Array.from(this.folders.values()).sort((a, b) => a.order - b.order);
  }

  public getFolder(id: string): ModelFolder | undefined {
    return this.folders.get(id.toLowerCase().trim());
  }

  public createFolder(input: CreateModelFolderInput): ModelFolder {
    const id = (input.id || input.name.toLowerCase().replace(/[^a-z0-9_-]/g, '-')).trim();
    if (this.folders.has(id)) {
      throw new Error(`Model folder with id '${id}' already exists`);
    }

    const now = new Date().toISOString();
    const folder: ModelFolder = {
      id,
      name: input.name.trim(),
      description: input.description?.trim(),
      icon: input.icon || 'folder',
      color: input.color || 'emerald',
      modelIds: input.modelIds ? Array.from(new Set(input.modelIds.map(m => m.trim().toLowerCase()))) : [],
      order: input.order ?? this.folders.size + 1,
      isDefault: Boolean(input.isDefault),
      createdAt: now,
      updatedAt: now
    };

    this.folders.set(id, folder);
    this.savePersistedState();
    return folder;
  }

  public updateFolder(id: string, patch: UpdateModelFolderInput): ModelFolder {
    const existing = this.folders.get(id.toLowerCase().trim());
    if (!existing) {
      throw new Error(`Model folder '${id}' not found`);
    }

    const updated: ModelFolder = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      icon: patch.icon !== undefined ? patch.icon : existing.icon,
      color: patch.color !== undefined ? patch.color : existing.color,
      modelIds:
        patch.modelIds !== undefined
          ? Array.from(new Set(patch.modelIds.map(m => m.trim().toLowerCase())))
          : existing.modelIds,
      order: patch.order !== undefined ? patch.order : existing.order,
      updatedAt: new Date().toISOString()
    };

    this.folders.set(existing.id, updated);
    this.savePersistedState();
    return updated;
  }

  public deleteFolder(id: string): boolean {
    const key = id.toLowerCase().trim();
    if (!this.folders.has(key)) {
      return false;
    }
    this.folders.delete(key);
    this.savePersistedState();
    return true;
  }

  public assignModel(folderId: string, modelId: string): ModelFolder {
    const folder = this.getFolder(folderId);
    if (!folder) {
      throw new Error(`Model folder '${folderId}' not found`);
    }

    const targetModel = modelId.trim().toLowerCase();
    if (folder.modelIds.includes(targetModel)) {
      return folder;
    }

    const updatedModelIds = [...folder.modelIds, targetModel];
    return this.updateFolder(folder.id, { modelIds: updatedModelIds });
  }

  public unassignModel(folderId: string, modelId: string): ModelFolder {
    const folder = this.getFolder(folderId);
    if (!folder) {
      throw new Error(`Model folder '${folderId}' not found`);
    }

    const targetModel = modelId.trim().toLowerCase();
    const updatedModelIds = folder.modelIds.filter(m => m !== targetModel);
    return this.updateFolder(folder.id, { modelIds: updatedModelIds });
  }

  public findFoldersForModel(modelId: string): ModelFolder[] {
    const target = modelId.trim().toLowerCase();
    return this.listFolders().filter(
      f =>
        f.modelIds.includes(target) ||
        f.modelIds.some(m => target.endsWith('/' + m) || m.endsWith('/' + target))
    );
  }

  public resetToDefaults(): ModelFolder[] {
    this.folders.clear();
    this.populateDefaultSmartFolders();
    return this.listFolders();
  }
}
