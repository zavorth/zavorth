import { z } from 'zod';

export type PrismTemplateCategory =
  | 'metric'
  | 'visualization'
  | 'tabular'
  | 'interactive'
  | 'temporal'
  | 'geo'
  | 'custom';

export type PrismChannelTarget =
  | 'web'
  | 'desktop'
  | 'cli'
  | 'telegram'
  | 'discord'
  | 'whatsapp';

export type PrismWidgetSize =
  | 'inline'
  | 'compact'
  | 'expanded'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | 'full';

export interface PrismTemplateExpansionResult {
  readonly templateId: string;
  readonly title: string;
  readonly size: PrismWidgetSize;
  readonly html: string;
  readonly css: string;
  readonly jsFunctions: string;
  readonly jsExpressions: readonly string[];
  readonly externalScripts: readonly string[];
  readonly initialHeight: number;
}

export interface PrismTemplateDescriptor<TProps = unknown> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: PrismTemplateCategory;
  readonly schema: z.ZodType<TProps>;
  readonly supportedChannels: readonly PrismChannelTarget[];
  readonly defaultSize: PrismWidgetSize;
  readonly promptSignature: string;
  expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: TProps;
  }): PrismTemplateExpansionResult;
  degradeToText(props: TProps, title?: string): string;
}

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
