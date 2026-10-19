import type {
  IPrismTemplateRepository,
  PrismTemplateCategory,
  PrismTemplateDescriptor,
} from '../contracts/IPrismTemplateRepository.js';
import { PrismTemplateCatalog } from '../../infrastructure/templates/PrismTemplateCatalog.js';

export interface PrismApiTemplateItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: PrismTemplateCategory;
  readonly supportedChannels: readonly string[];
  readonly defaultSize: string;
  readonly promptSignature: string;
}

export interface PrismApiTemplateResponse {
  readonly total: number;
  readonly templates: readonly PrismApiTemplateItem[];
}

export interface PrismToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: {
    readonly type: string;
    readonly properties?: Record<string, unknown>;
    readonly required?: readonly string[];
  };
}

export interface ListTemplatesToolResult {
  readonly success: boolean;
  readonly data: {
    readonly total: number;
    readonly category: string;
    readonly templates: readonly Record<string, unknown>[];
  };
}

export class ListTemplatesTool {
  public readonly name = 'zavorth_list_templates';
  public readonly description =
    'Lists all available generative UI Prism macro-templates with their schemas, categories, and prompt signatures.';

  public readonly parameters = {
    type: 'object',
    properties: {
      category: {
        type: 'string',
        enum: ['metric', 'visualization', 'tabular', 'interactive', 'temporal', 'geo', 'custom'],
        description: 'Optional filter by template category.',
      },
    },
    required: [] as string[],
  };

  public constructor(private readonly templateCatalogService: PrismTemplateCatalogService) {}

  public async execute(args?: Record<string, unknown>): Promise<ListTemplatesToolResult> {
    const category = typeof args?.category === 'string' ? (args.category as PrismTemplateCategory) : undefined;
    const items = this.templateCatalogService.getTemplates(category);

    return {
      success: true,
      data: {
        total: items.length,
        category: category || 'all',
        templates: items.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          description: t.description,
          defaultSize: t.defaultSize,
          channels: t.supportedChannels,
          signature: t.promptSignature,
        })),
      },
    };
  }
}

export class PrismTemplateCatalogService {
  private static instance: PrismTemplateCatalogService | null = null;

  public constructor(
    private readonly repository: IPrismTemplateRepository = PrismTemplateCatalog.getInstance(),
  ) {}

  public static getInstance(repository?: IPrismTemplateRepository): PrismTemplateCatalogService {
    if (!PrismTemplateCatalogService.instance) {
      PrismTemplateCatalogService.instance = new PrismTemplateCatalogService(
        repository ?? PrismTemplateCatalog.getInstance(),
      );
    }
    return PrismTemplateCatalogService.instance;
  }

  public static resetInstance(): void {
    PrismTemplateCatalogService.instance = null;
  }

  public getTemplates(category?: PrismTemplateCategory): readonly PrismTemplateDescriptor[] {
    return this.repository.listTemplates(category);
  }

  public getApiTemplates(category?: PrismTemplateCategory): PrismApiTemplateResponse {
    const descriptors = this.getTemplates(category);
    return {
      total: descriptors.length,
      templates: descriptors.map((d) => ({
        id: d.id,
        name: d.name,
        description: d.description,
        category: d.category,
        supportedChannels: d.supportedChannels,
        defaultSize: d.defaultSize,
        promptSignature: d.promptSignature,
      })),
    };
  }

  public createListTemplatesTool(): ListTemplatesTool {
    return new ListTemplatesTool(this);
  }

  public getToolDefinitions(): PrismToolDefinition[] {
    const tool = this.createListTemplatesTool();
    return [
      {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    ];
  }
}
