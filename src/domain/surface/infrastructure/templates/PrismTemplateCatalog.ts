import vm from 'node:vm';
import type {
  IPrismTemplateRepository,
  PrismTemplateCategory,
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../application/contracts/IPrismTemplateRepository.js';
import { MetricCardTemplate } from './MetricCardTemplate.js';
import { ChartViewTemplate } from './ChartViewTemplate.js';
import { DataTableTemplate } from './DataTableTemplate.js';
import { InteractiveFormTemplate } from './InteractiveFormTemplate.js';
import { TimelineViewTemplate } from './TimelineViewTemplate.js';
import { MapViewTemplate } from './MapViewTemplate.js';
import { SandboxedTemplateRenderer } from './SandboxedTemplateRenderer.js';
import { logger } from '../../../../logger.js';

/** Namespace prefix for every runtime-registered template. Core ids never contain dots. */
export const DYNAMIC_TEMPLATE_NAMESPACE = 'mod';

export class PrismTemplateCatalog implements IPrismTemplateRepository {
  private static instance: PrismTemplateCatalog | null = null;
  private readonly templates = new Map<string, PrismTemplateDescriptor<unknown>>();
  private readonly sandboxedRenderer = new SandboxedTemplateRenderer();

  public constructor() {
    this.registerDefaults();
  }

  public static getInstance(): PrismTemplateCatalog {
    if (!PrismTemplateCatalog.instance) {
      PrismTemplateCatalog.instance = new PrismTemplateCatalog();
    }
    return PrismTemplateCatalog.instance;
  }

  public static resetInstance(): void {
    PrismTemplateCatalog.instance = null;
  }

  private registerDefaults(): void {
    this.register(new MetricCardTemplate());
    this.register(new ChartViewTemplate());
    this.register(new DataTableTemplate());
    this.register(new InteractiveFormTemplate());
    this.register(new TimelineViewTemplate());
    this.register(new MapViewTemplate());
  }

  public register<T>(descriptor: PrismTemplateDescriptor<T>): void {
    if (!descriptor.id) {
      throw new Error('Template descriptor must have a non-empty id.');
    }
    this.templates.set(descriptor.id, descriptor);
  }

  public unregister(id: string): boolean {
    if (!id) return false;
    if (this.templates.has(id) && !id.startsWith(`${DYNAMIC_TEMPLATE_NAMESPACE}.`)) {
      // Core templates are part of the shipped catalog and never removable.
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
      throw new Error(`Prism template not found: "${templateId}". Available: ${Array.from(this.templates.keys()).join(', ')}`);
    }

    const title = input.title || descriptor.name;
    const result = descriptor.expand({
      title,
      size: input.size,
      props: input.props,
    });

    // AST syntax validation on the combined script blocks to guarantee runtime safety
    const combinedScript = `${result.jsFunctions}\n${result.jsExpressions.join('\n')}`.trim();
    if (combinedScript) {
      try {
        new vm.Script(combinedScript, { filename: `prism-template-${templateId}.js` });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error(`[PrismTemplateCatalog] Generated script syntax error for template "${templateId}": ${message}`);
        throw new Error(`Prism template "${templateId}" generated invalid JavaScript: ${message}`);
      }
    }

    return result;
  }

  public degradeToText(templateId: string, props: unknown, title?: string): string {
    const descriptor = this.getTemplate(templateId);
    if (!descriptor) {
      return `[WIDGET: ${title || templateId}] ${JSON.stringify(props)}`;
    }
    try {
      return descriptor.degradeToText(props, title);
    } catch {
      return `[WIDGET: ${title || descriptor.name}] ${JSON.stringify(props)}`;
    }
  }

  public getSandboxedRenderer(): SandboxedTemplateRenderer {
    return this.sandboxedRenderer;
  }

  public async expandDynamicCode(
    code: string,
    props: Record<string, unknown>,
    options?: {
      readonly title?: string;
      readonly size?: PrismWidgetSize;
      readonly timeoutMs?: number;
    },
  ): Promise<PrismTemplateExpansionResult> {
    const renderResult = await this.sandboxedRenderer.render(code, props, {
      timeoutMs: options?.timeoutMs,
    });
    if (!renderResult.ok) {
      const reason = 'reason' in renderResult ? renderResult.reason : 'unknown error';
      throw new Error(`Dynamic template rendering failed: ${reason}`);
    }
    const size = options?.size ?? 'md';
    return {
      templateId: `${DYNAMIC_TEMPLATE_NAMESPACE}.dynamic`,
      title: options?.title ?? 'Dynamic Template',
      size,
      html: renderResult.result.html,
      css: renderResult.result.css ?? '',
      jsFunctions: renderResult.result.jsFunctions ?? '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight: 320,
    };
  }

  public generatePromptCatalog(): string {
    const entries = Array.from(this.templates.values()).map((t) => {
      return `- **${t.id}** (${t.category}): ${t.description}\n  *Props:* \`${t.promptSignature}\``;
    });

    return [
      '### Available PrismUI Macro-Templates',
      'When rendering common visual UI, prefer using a macro-template with `report` or `props` to save 90%+ tokens over writing raw HTML:',
      ...entries,
      'If none of the templates fit, you can still generate arbitrary HTML/CSS/JS in `widget_code`.',
    ].join('\n');
  }
}
