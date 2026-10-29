/**
 * Declarative template factory — turns a data-only declaration into a live
 * Prism template descriptor.
 *
 * The factory owns the render rules so no other module has to: fields become
 * a Zod schema, `{{key}}` becomes an escaped substitution, `{{#each key}}`
 * becomes a repeated block, and the text degradation is generated from the
 * same declaration. Declarations never carry executable code.
 */

import { z } from 'zod';

import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
} from '../../application/contracts/IPrismTemplateRepository.js';
import type { PrismTemplateDeclaration } from '../../application/contracts/PrismTemplateDeclarationContract.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight } from './templateUtils.js';
import { SandboxedTemplateRenderer } from './SandboxedTemplateRenderer.js';

/**
 * Stamps the motion intent on the first root element as a data attribute.
 * The attribute is intent, not implementation: any renderer honors it its
 * own way, and text degradation ignores it. Non-markup bodies degrade to no
 * motion rather than producing broken markup.
 */
export function applyMotionAttribute(bodyHtml: string, token: string): string {
  const rootMatch = /^\s*<([a-zA-Z][a-zA-Z0-9-]*)((\s[^>]*)?)>/.exec(bodyHtml);
  if (!rootMatch) return bodyHtml;
  const tagName = rootMatch[1] as string;
  const attributes = rootMatch[2] ?? '';
  const openTagEnd = bodyHtml.indexOf('>');
  const remainder = bodyHtml.slice(openTagEnd + 1);
  return `<${tagName}${attributes} data-motion="${token}">${remainder}`;
}

const BLOCK_OPEN_PATTERN = /\{\{#each\s+([a-zA-Z0-9_]+)\}\}/;
const BLOCK_CLOSE_PATTERN = /\{\{\/each\}\}/;
const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function buildDeclarationSchema(
  declaration: PrismTemplateDeclaration,
): z.ZodType<Record<string, unknown>> {
  const shape: Record<string, z.ZodType> = {};
  for (const field of declaration.fields) {
    let schema: z.ZodType;
    switch (field.type) {
      case 'number':
        schema = z.coerce.number();
        break;
      case 'boolean':
        schema = z.coerce.boolean();
        break;
      case 'enum':
        schema = z.enum(field.enumValues as [string, ...string[]]);
        break;
      default:
        schema = z.string();
    }
    if (field.list) {
      schema = z.array(schema);
    }
    if (!field.required) {
      schema = schema.optional();
    }
    if (field.default !== undefined) {
      schema = schema.default(field.default as never);
    }
    shape[field.key] = schema;
  }
  return z.object(shape) as unknown as z.ZodType<Record<string, unknown>>;
}

function findMatchingClose(
  segment: string,
  from: number,
): { start: number; end: number } | null {
  let depth = 1;
  let cursor = from;
  while (cursor < segment.length) {
    const rest = segment.slice(cursor);
    const open = BLOCK_OPEN_PATTERN.exec(rest);
    const close = BLOCK_CLOSE_PATTERN.exec(rest);
    if (!close) return null;
    if (open && open.index < close.index) {
      depth += 1;
      cursor += open.index + open[0].length;
      continue;
    }
    depth -= 1;
    if (depth === 0) {
      return { start: cursor + close.index, end: cursor + close.index + close[0].length };
    }
    cursor += close.index + close[0].length;
  }
  return null;
}

function toItemScope(key: string, item: unknown): Record<string, unknown> {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    return { ...(item as Record<string, unknown>) };
  }
  return { [key]: item };
}

function substitutePlaceholders(segment: string, scope: Record<string, unknown>): string {
  return segment.replace(PLACEHOLDER_PATTERN, (match, key: string) => {
    if (!(key in scope)) return match;
    const value = scope[key];
    if (value === undefined || value === null) return '';
    return escapeHtml(String(value));
  });
}

/** Renders a template body: placeholders substituted with escaping, `{{#each}}` blocks repeated. */
export function renderTemplateBody(
  bodyHtml: string,
  scope: Record<string, unknown>,
): string {
  let output = '';
  let cursor = 0;
  while (cursor < bodyHtml.length) {
    const rest = bodyHtml.slice(cursor);
    const open = BLOCK_OPEN_PATTERN.exec(rest);
    if (!open) {
      output += substitutePlaceholders(rest, scope);
      break;
    }
    const openStart = cursor + open.index;
    output += substitutePlaceholders(bodyHtml.slice(cursor, openStart), scope);
    const key = open[1] as string;
    const bodyStart = openStart + open[0].length;
    const close = findMatchingClose(bodyHtml, bodyStart);
    if (!close) {
      output += substitutePlaceholders(bodyHtml.slice(openStart), scope);
      break;
    }
    const items = Array.isArray(scope[key]) ? scope[key] : [];
    for (const item of items) {
      output += renderTemplateBody(bodyHtml.slice(bodyStart, close.start), toItemScope(key, item));
    }
    cursor = close.end;
  }
  return output;
}

export function degradeDeclarationToText(
  declaration: PrismTemplateDeclaration,
  props: Record<string, unknown>,
  title?: string,
): string {
  const lines: string[] = [`[${declaration.name}] ${title ?? ''}`.trim()];
  for (const field of declaration.fields) {
    const value = props[field.key];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      lines.push(`- ${field.label}: ${value.length} item(s)`);
      for (const item of value.slice(0, 12)) {
        lines.push(`  - ${typeof item === 'object' ? JSON.stringify(item) : escapeHtml(String(item))}`);
      }
      continue;
    }
    lines.push(`- ${field.label}: ${escapeHtml(String(value))}`);
  }
  return lines.join('\n');
}

export class DeclarativePrismTemplate implements PrismTemplateDescriptor<Record<string, unknown>> {
  public readonly id: string;
  public readonly name: string;
  public readonly description: string;
  public readonly category: PrismTemplateDeclaration['category'];
  public readonly supportedChannels: PrismTemplateDeclaration['supportedChannels'];
  public readonly defaultSize: NonNullable<PrismTemplateDeclaration['defaultSize']>;
  public readonly promptSignature: string;
  public readonly schema: z.ZodType<Record<string, unknown>>;
  private readonly declaration: PrismTemplateDeclaration;

  public constructor(declaration: PrismTemplateDeclaration, templateId: string) {
    this.declaration = declaration;
    this.id = templateId;
    this.name = declaration.name;
    this.description = declaration.description;
    this.category = declaration.category;
    this.supportedChannels = declaration.supportedChannels;
    this.defaultSize = declaration.defaultSize ?? 'compact';
    this.promptSignature = buildPromptSignature(declaration);
    this.schema = buildDeclarationSchema(declaration);
  }

  public expand(input: {
    readonly title: string;
    readonly size?: PrismTemplateDeclaration['defaultSize'];
    readonly props: Record<string, unknown>;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props ?? {});
    const size = input.size ?? this.defaultSize;
    let html = renderTemplateBody(this.declaration.bodyHtml ?? '', validated);
    let css = [getBasePrismStyles(), this.declaration.css ?? ''].filter(Boolean).join('\n');
    let jsFunctions = '';
    let jsExpressions: readonly string[] = [];

    if (this.declaration.renderer) {
      const sandboxedRenderer = new SandboxedTemplateRenderer();
      const renderResult = sandboxedRenderer.renderSync(this.declaration.renderer, validated);
      if (renderResult.ok) {
        html = renderResult.result.html;
        if (renderResult.result.css) {
          css = [getBasePrismStyles(), this.declaration.css ?? '', renderResult.result.css].filter(Boolean).join('\n');
        }
        if (renderResult.result.jsFunctions) {
          jsFunctions = renderResult.result.jsFunctions;
        }
        if (renderResult.result.jsExpressions) {
          jsExpressions = renderResult.result.jsExpressions;
        }
      }
    }
    const motionToken = this.declaration.motion ?? 'none';
    return {
      templateId: this.id,
      title: input.title,
      size,
      html: motionToken === 'none' ? html : applyMotionAttribute(html, motionToken),
      css,
      jsFunctions,
      jsExpressions,
      externalScripts: [],
      initialHeight: resolveSizeHeight(size, 260),
    };
  }

  public degradeToText(props: Record<string, unknown>, title?: string): string {
    const validated = this.schema.safeParse(props ?? {});
    const resolved = validated.success ? validated.data : (props ?? {});
    return degradeDeclarationToText(this.declaration, resolved, title);
  }
}

function buildPromptSignature(declaration: PrismTemplateDeclaration): string {
  const fields = declaration.fields
    .map((field) => {
      const optional = field.required ? '' : '?';
      const list = field.list ? '[]' : '';
      const kind =
        field.type === 'enum'
          ? (field.enumValues ?? []).map((value) => `"${value}"`).join('|')
          : field.type;
      return `${field.key}${optional}: ${kind}${list}`;
    })
    .join(', ');
  return `{ ${fields} }`;
}
