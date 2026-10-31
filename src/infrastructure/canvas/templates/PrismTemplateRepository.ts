import type {
  IPrismTemplateRepository,
  PrismTemplateCategory,
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../../domain/surface/contracts/IPrismTemplateRepository.js';
import { MetricCardTemplate } from '../../../domain/surface/infrastructure/templates/MetricCardTemplate.js';
import { ChartViewTemplate } from '../../../domain/surface/infrastructure/templates/ChartViewTemplate.js';
import { DataTableTemplate } from '../../../domain/surface/infrastructure/templates/DataTableTemplate.js';
import { InteractiveFormTemplate } from '../../../domain/surface/infrastructure/templates/InteractiveFormTemplate.js';
import { TimelineViewTemplate } from '../../../domain/surface/infrastructure/templates/TimelineViewTemplate.js';
import { MapViewTemplate } from '../../../domain/surface/infrastructure/templates/MapViewTemplate.js';
import { CardViewTemplate } from './CardViewTemplate.js';
import { PrismPromptGenerator } from './PrismPromptGenerator.js';

export const DYNAMIC_TEMPLATE_NAMESPACE = 'mod';

export class PrismTemplateRepository implements IPrismTemplateRepository {
  private readonly templates = new Map<string, PrismTemplateDescriptor<unknown>>();

  public constructor() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    this.register(new MetricCardTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new ChartViewTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new DataTableTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new InteractiveFormTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new TimelineViewTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new MapViewTemplate() as unknown as PrismTemplateDescriptor);
    this.register(new CardViewTemplate() as unknown as PrismTemplateDescriptor);
  }

  public register<T>(descriptor: PrismTemplateDescriptor<T>): void {
    if (!descriptor.id) {
      throw new Error('Template descriptor must have a non-empty id.');
    }
    this.templates.set(descriptor.id, descriptor as unknown as PrismTemplateDescriptor);
  }

  public unregister(id: string): boolean {
    if (!id) return false;
    if (this.templates.has(id) && !id.startsWith(`${DYNAMIC_TEMPLATE_NAMESPACE}.`)) {
      // Core templates are part of the baseline catalog and protected from deletion
      return false;
    }
    return this.templates.delete(id);
  }

  public getTemplate(id: string): PrismTemplateDescriptor | null {
    return this.templates.get(id) ?? null;
  }

  public hasTemplate(id: string): boolean {
    return this.templates.has(id);
  }

  public listTemplates(category?: PrismTemplateCategory): readonly PrismTemplateDescriptor[] {
    const all = Array.from(this.templates.values());
    if (category) {
      return all.filter((t) => t.category === category);
    }
    return all;
  }

  public expand(
    templateId: string,
    input: {
      readonly title?: string;
      readonly size?: PrismWidgetSize;
      readonly props: unknown;
    },
  ): PrismTemplateExpansionResult {
    const descriptor = this.getTemplate(templateId);
    if (!descriptor) {
      throw new Error(
        `Prism template not found: "${templateId}". Available: ${Array.from(this.templates.keys()).join(', ')}`,
      );
    }

    const title = input.title || descriptor.name;
    return descriptor.expand({
      title,
      size: input.size,
      props: input.props,
    });
  }

  public degradeToText(templateId: string, props: unknown, title?: string): string {
    const descriptor = this.getTemplate(templateId);
    if (!descriptor) {
      return `[SURFACE: ${templateId}] ${title || 'Untitled'}`;
    }
    return descriptor.degradeToText(props, title);
  }

  public generatePromptCatalog(): string {
    return PrismPromptGenerator.generatePrompt(this);
  }
}
