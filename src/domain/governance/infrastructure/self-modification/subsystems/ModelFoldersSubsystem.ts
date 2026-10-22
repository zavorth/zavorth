import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  ModelFolderService,
  type ModelFolder,
  type ModelFolderServiceOptions
} from '../../../../providers/application/services/ModelFolderService.js';

export class ModelFoldersSubsystem implements SelfConfigSubsystem {
  public readonly id = 'model_folders';
  public readonly sensitivity = 'normal' as const;

  private readonly folderService: ModelFolderService;

  constructor(options?: ModelFolderServiceOptions) {
    this.folderService = new ModelFolderService(options);
  }

  public getFolderService(): ModelFolderService {
    return this.folderService;
  }

  public describe(): SelfConfigDescription {
    const folders = this.folderService.listFolders();
    return {
      summary: `Manages declarative model groupings and smart categorization (${folders.length} active folders).`,
      state: {
        totalFolders: folders.length,
        folders: folders.map(f => ({
          id: f.id,
          name: f.name,
          icon: f.icon,
          color: f.color,
          modelCount: f.modelIds.length,
          models: f.modelIds
        }))
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['create', 'update', 'delete', 'assign', 'unassign', 'reset'],
            description: 'Operation to perform on model folders'
          },
          id: {
            type: 'string',
            description: 'Target folder identifier'
          },
          name: {
            type: 'string',
            description: 'Folder display name'
          },
          description: {
            type: 'string',
            description: 'Optional folder description'
          },
          icon: {
            type: 'string',
            description: 'Codicon icon name'
          },
          color: {
            type: 'string',
            description: 'Accent color (emerald, amber, indigo, rose, sky)'
          },
          modelId: {
            type: 'string',
            description: 'Model identifier to assign or unassign'
          },
          modelIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Array of model IDs for folder'
          }
        }
      }
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;
    if (typeof action !== 'string') {
      return { ok: false, errors: ['Missing required string property "action"'] };
    }

    const errors: string[] = [];

    switch (action) {
      case 'create': {
        if (!change.name || typeof change.name !== 'string' || !change.name.trim()) {
          errors.push('Property "name" must be a non-empty string');
        }
        break;
      }
      case 'update': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid folder identifier');
        }
        break;
      }
      case 'delete': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid folder identifier');
        }
        break;
      }
      case 'assign':
      case 'unassign': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid folder identifier');
        }
        if (!change.modelId || typeof change.modelId !== 'string') {
          errors.push('Property "modelId" must be a valid model identifier');
        }
        break;
      }
      case 'reset':
        break;
      default:
        errors.push(`Unsupported action "${action}". Allowed: create, update, delete, assign, unassign, reset`);
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid change for subsystem "${this.id}": ${validation.errors.join(', ')}`);
    }

    const action = change.action as string;

    switch (action) {
      case 'create': {
        const created = this.folderService.createFolder({
          id: typeof change.id === 'string' ? change.id : undefined,
          name: change.name as string,
          description: typeof change.description === 'string' ? change.description : undefined,
          icon: typeof change.icon === 'string' ? change.icon : undefined,
          color: typeof change.color === 'string' ? change.color : undefined,
          modelIds: Array.isArray(change.modelIds) ? (change.modelIds as string[]) : []
        });
        return { success: true, action: 'create', folder: created };
      }
      case 'update': {
        const updated = this.folderService.updateFolder(change.id as string, {
          name: typeof change.name === 'string' ? change.name : undefined,
          description: typeof change.description === 'string' ? change.description : undefined,
          icon: typeof change.icon === 'string' ? change.icon : undefined,
          color: typeof change.color === 'string' ? change.color : undefined,
          modelIds: Array.isArray(change.modelIds) ? (change.modelIds as string[]) : undefined
        });
        return { success: true, action: 'update', folder: updated };
      }
      case 'delete': {
        const deleted = this.folderService.deleteFolder(change.id as string);
        return { success: deleted, action: 'delete', id: change.id };
      }
      case 'assign': {
        const assigned = this.folderService.assignModel(change.id as string, change.modelId as string);
        return { success: assigned, action: 'assign', id: change.id, modelId: change.modelId };
      }
      case 'unassign': {
        const unassigned = this.folderService.unassignModel(change.id as string, change.modelId as string);
        return { success: unassigned, action: 'unassign', id: change.id, modelId: change.modelId };
      }
      case 'reset': {
        const folders = this.folderService.resetToDefaults();
        return { success: true, action: 'reset', totalFolders: folders.length };
      }
      default:
        return { success: false, action };
    }
  }

  public snapshot(): Record<string, unknown> {
    return {
      folders: this.folderService.listFolders()
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (Array.isArray(snapshot.folders)) {
      this.folderService.resetToDefaults();
      for (const folder of snapshot.folders as ModelFolder[]) {
        if (folder.isDefault) {
          this.folderService.updateFolder(folder.id, folder);
        } else {
          this.folderService.createFolder(folder);
        }
      }
    }
  }
}
