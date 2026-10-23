import { z } from 'zod';
import { logger } from '../../../logger.js';

/**
 * PrismUI Native Component Catalog (F1).
 *
 * Macro-templates the LLM can compose into dashboards, briefs and chat
 * without writing raw HTML/CSS/JS from scratch. Each template declares a
 * Zod schema for its data, a text-degradation function for non-rich
 * channels, and a compact HTML/CSS renderer injected into the sandbox
 * iframe.
 */

export type PrismTemplateCategory =
  | 'metric'
  | 'visualization'
  | 'tabular'
  | 'interactive'
  | 'temporal'
  | 'geo'
  | 'custom';

export type PrismChannelTarget = 'web' | 'desktop' | 'cli' | 'telegram' | 'discord' | 'whatsapp';

export type PrismWidgetSize = 'compact' | 'inline' | 'expanded' | 'lg' | 'xl' | 'full' | 'sm' | 'md';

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
  expand(input: { readonly title: string; readonly size?: PrismWidgetSize; readonly props: TProps }): PrismTemplateExpansionResult;
  degradeToText(props: TProps, title?: string): string;
}

export interface IPrismTemplateRepository {
  getTemplate(id: string): PrismTemplateDescriptor | null;
  listTemplates(): readonly PrismTemplateDescriptor[];
  expand(templateId: string, input: { title?: string; size?: PrismWidgetSize; props: unknown }): PrismTemplateExpansionResult;
  degradeToText(templateId: string, props: unknown, title?: string): string;
  generatePromptCatalog(): string;
}

export class PrismTemplateExpansionError extends Error {
  public readonly code = 'TEMPLATE_EXPANSION_ERROR';
  public readonly templateId: string;
  public constructor(templateId: string, message: string) {
    super(`Template expansion failed for "${templateId}": ${message}`);
    this.name = 'PrismTemplateExpansionError';
    this.templateId = templateId;
  }
}

export class PrismTemplateNotFoundError extends Error {
  public readonly code = 'TEMPLATE_NOT_FOUND';
  public readonly templateId: string;
  public constructor(templateId: string) {
    super(`Template "${templateId}" not found in the PrismUI catalog.`);
    this.name = 'PrismTemplateNotFoundError';
    this.templateId = templateId;
  }
}
