import { logger } from '../../../../logger.js';
import type {
  IPrismTemplateRepository,
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { MetricCardTemplate } from './MetricCardTemplate.js';
import { ChartViewTemplate } from './ChartViewTemplate.js';
import { DataTableTemplate } from './DataTableTemplate.js';
import { InteractiveFormTemplate } from './InteractiveFormTemplate.js';
import { TimelineViewTemplate } from './TimelineViewTemplate.js';
import { MapViewTemplate } from './MapViewTemplate.js';

export class PrismTemplateCatalog implements IPrismTemplateRepository {
  private static instance: PrismTemplateCatalog | null = null;
  private readonly templates = new Map<string, PrismTemplateDescriptor>();

  public constructor() {
    if (PrismTemplateCatalog.instance) {
      return PrismTemplateCatalog.instance;
    }
    this.register(MetricCardTemplate);
    this.register(ChartViewTemplate);
    this.register(DataTableTemplate);
    this.register(InteractiveFormTemplate);
    this.register(TimelineViewTemplate);
    this.register(MapViewTemplate);
    PrismTemplateCatalog.instance = this;
  }

  public static getInstance(): PrismTemplateCatalog {
    const existing = PrismTemplateCatalog.instance;
    if (existing) {
      return existing;
    }
    new PrismTemplateCatalog();
    const created = PrismTemplateCatalog.instance;
    if (!created) {
      throw new Error('PrismTemplateCatalog constructor did not register the singleton instance.');
    }
    return created;
  }

  public static resetInstance(): void {
    PrismTemplateCatalog.instance = null;
  }

  public register(descriptor: PrismTemplateDescriptor): void {
    this.templates.set(descriptor.id, descriptor);
  }

  public getTemplate(id: string): PrismTemplateDescriptor | null {
    return this.templates.get(id) ?? null;
  }

  public hasTemplate(id: string): boolean {
    return this.templates.has(id);
  }

  public listTemplates(): readonly PrismTemplateDescriptor[] {
    return Array.from(this.templates.values());
  }

  public expand(
    templateId: string,
    input: { title?: string; size?: PrismWidgetSize; props: unknown },
  ): PrismTemplateExpansionResult {
    const template = this.templates.get(templateId);
    if (!template) {
      throw new Error(`Unknown template "${templateId}". Available: ${Array.from(this.templates.keys()).join(', ')}`);
    }
    return template.expand({
      title: input.title ?? templateId,
      size: input.size,
      props: input.props,
    });
  }

  public degradeToText(templateId: string, props: unknown, title?: string): string {
    const template = this.templates.get(templateId);
    if (!template) return title ?? `[${templateId}]`;
    try {
      return template.degradeToText(props, title);
    } catch (err: unknown) {
      logger.warn('[PrismTemplateCatalog] Text degradation failed', {
        templateId,
        error: err instanceof Error ? err.message : String(err),
      });
      return title ?? `[${templateId}]`;
    }
  }

  public generatePromptCatalog(): string {
    const lines: string[] = [];
    for (const template of this.templates.values()) {
      lines.push(`### \`${template.id}\` (${template.name})`);
      lines.push(`- **Category**: ${template.category}`);
      lines.push(`- **Description**: ${template.description}`);
      lines.push(`- **Default Size**: ${template.defaultSize}`);
      lines.push(`- **Channels**: ${template.supportedChannels.join(', ')}`);
      lines.push('```typescript');
      lines.push(template.promptSignature);
      lines.push('```');
      lines.push('');
    }
    return lines.join('\n');
  }
}
