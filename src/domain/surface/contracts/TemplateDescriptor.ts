import { z } from 'zod';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type PrismTemplateCategory =
  | 'metric'
  | 'visualization'
  | 'tabular'
  | 'interactive'
  | 'temporal'
  | 'geo'
  | 'card'
  | 'custom';

export const PRISM_TEMPLATE_CATEGORIES: readonly PrismTemplateCategory[] = [
  'metric',
  'visualization',
  'tabular',
  'interactive',
  'temporal',
  'geo',
  'card',
  'custom',
] as const;

export type PrismChannelTarget =
  | 'web'
  | 'desktop'
  | 'cli'
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp';

export const PRISM_CHANNEL_TARGETS: readonly PrismChannelTarget[] = [
  'web',
  'desktop',
  'cli',
  CHANNEL_IDS.telegram,
  CHANNEL_IDS.discord,
  'whatsapp',
] as const;

export type PrismWidgetSize =
  | 'inline'
  | 'compact'
  | 'expanded'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | 'full';

export const PRISM_WIDGET_SIZES: readonly PrismWidgetSize[] = [
  'inline',
  'compact',
  'expanded',
  'sm',
  'md',
  'lg',
  'xl',
  'full',
] as const;

export const prismWidgetSizeSchema = z.enum([
  'inline',
  'compact',
  'expanded',
  'sm',
  'md',
  'lg',
  'xl',
  'full',
]);

export const prismTemplateCategorySchema = z.enum([
  'metric',
  'visualization',
  'tabular',
  'interactive',
  'temporal',
  'geo',
  'card',
  'custom',
]);

export const prismChannelTargetSchema = z.enum([
  'web',
  'desktop',
  'cli',
  CHANNEL_IDS.telegram,
  CHANNEL_IDS.discord,
  'whatsapp',
]);

export const prismTemplateExpansionResultSchema = z.object({
  templateId: z.string().min(1),
  title: z.string(),
  size: prismWidgetSizeSchema,
  html: z.string(),
  css: z.string(),
  jsFunctions: z.string(),
  jsExpressions: z.array(z.string()),
  externalScripts: z.array(z.string()),
  initialHeight: z.number().nonnegative(),
});

export type PrismTemplateExpansionResult = z.infer<typeof prismTemplateExpansionResultSchema>;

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

export const prismTemplateMetadataSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  category: prismTemplateCategorySchema,
  supportedChannels: z.array(prismChannelTargetSchema).min(1),
  defaultSize: prismWidgetSizeSchema,
  promptSignature: z.string().min(1),
});

export type PrismTemplateMetadata = z.infer<typeof prismTemplateMetadataSchema>;
