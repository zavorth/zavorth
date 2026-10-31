import type {
  PrismChannelTarget,
  PrismTemplateCategory,
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from './TemplateDescriptor.js';

export interface IPrismTemplateRepository {
  register<T>(descriptor: PrismTemplateDescriptor<T>): void;
  /** Removes a runtime-registered template. Core catalog ids are protected. */
  unregister(id: string): boolean;
  getTemplate(id: string): PrismTemplateDescriptor | null;
  hasTemplate(id: string): boolean;
  listTemplates(category?: PrismTemplateCategory): readonly PrismTemplateDescriptor[];
  expand(
    templateId: string,
    input: {
      readonly title?: string;
      readonly size?: PrismWidgetSize;
      readonly props: unknown;
    },
  ): PrismTemplateExpansionResult;
  degradeToText(templateId: string, props: unknown, title?: string): string;
  generatePromptCatalog(): string;
}

export type {
  PrismChannelTarget,
  PrismTemplateCategory,
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
};
