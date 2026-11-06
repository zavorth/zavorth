import fs from 'node:fs';
import path from 'node:path';
import type { CliExecutionResult } from '../ZavorthCliContract.js';
import type { CommandExecutionParams } from '../descriptor/CommandDescriptorContract.js';
import { PrismTemplateCatalog } from '../../../domain/surface/infrastructure/templates/PrismTemplateCatalog.js';

export interface PromptGenerateOptions {
  output?: string;
  templates?: string[];
  format?: 'markdown' | 'json';
}

export function generatePrismPrompt(options: PromptGenerateOptions = {}): string {
  const catalog = PrismTemplateCatalog.getInstance();
  const format = options.format ?? 'markdown';
  const filterTemplates = options.templates;

  let descriptors = catalog.listTemplates();
  if (filterTemplates && filterTemplates.length > 0) {
    const filterSet = new Set(filterTemplates.map((t) => t.toLowerCase().trim()));
    descriptors = descriptors.filter((d) => filterSet.has(d.id.toLowerCase()));
  }

  if (format === 'json') {
    const jsonOutput = descriptors.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      category: d.category,
      supportedChannels: d.supportedChannels,
      defaultSize: d.defaultSize,
      promptSignature: d.promptSignature,
    }));
    return JSON.stringify({ templates: jsonOutput }, null, 2);
  }

  const sections: string[] = [
    '# Zavorth PrismUI System Prompt & Template Guidelines',
    '',
    'When visual data or interactive controls clarify complex states, use the `zavorth_show_widget` tool.',
    'Always prefer standard macro-templates before writing raw custom HTML/CSS/JS.',
    '',
    '## Available Macro Templates',
    '',
  ];

  for (const d of descriptors) {
    sections.push(`### \`${d.id}\` (${d.name})`);
    sections.push(`- **Category**: ${d.category}`);
    sections.push(`- **Description**: ${d.description}`);
    sections.push(`- **Default Size**: ${d.defaultSize}`);
    sections.push(`- **Channels**: ${d.supportedChannels.join(', ')}`);
    sections.push('```typescript');
    sections.push(d.promptSignature);
    sections.push('```');
    sections.push('');
  }

  sections.push('## Interactive State Governance');
  sections.push('All widgets execute inside a Zero-Trust sandbox with `window.ZavorthState`:');
  sections.push('- `window.ZavorthState.get(key?)`: Reads reactive state.');
  sections.push('- `window.ZavorthState.set(key, value)`: Mutates state (requires UserActivation).');
  sections.push('- `window.ZavorthState.emitAction(actionId, payload)`: Emits actions back to the agent session.');
  sections.push('');

  return sections.join('\n');
}

export async function handlePromptGenerateCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args = [], flags, writer } = params;

  let output: string | undefined;
  let templatesArg: string | undefined;
  let format: 'markdown' | 'json' = 'markdown';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === '--output' || arg === '-o') && args[i + 1]) {
      output = args[i + 1];
      i++;
    } else if (arg.startsWith('--output=')) {
      output = arg.split('=')[1];
    } else if ((arg === '--templates' || arg === '-t') && args[i + 1]) {
      templatesArg = args[i + 1];
      i++;
    } else if (arg.startsWith('--templates=')) {
      templatesArg = arg.split('=')[1];
    } else if (arg === '--format' && args[i + 1]) {
      const val = args[i + 1].toLowerCase();
      if (val === 'json' || val === 'markdown') format = val;
      i++;
    } else if (arg.startsWith('--format=')) {
      const val = arg.split('=')[1].toLowerCase();
      if (val === 'json' || val === 'markdown') format = val;
    }
  }

  const rawFlags = flags as Record<string, unknown>;
  if (rawFlags.output && typeof rawFlags.output === 'string') {
    output = rawFlags.output;
  }
  if (rawFlags.templates && typeof rawFlags.templates === 'string') {
    templatesArg = rawFlags.templates;
  }
  if (rawFlags.format === 'json') {
    format = 'json';
  }

  const templatesList = templatesArg
    ? templatesArg.split(',').map((t) => t.trim()).filter(Boolean)
    : undefined;

  const promptContent = generatePrismPrompt({
    output,
    templates: templatesList,
    format,
  });

  if (output) {
    const targetPath = path.resolve(process.cwd(), output);
    const parentDir = path.dirname(targetPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    fs.writeFileSync(targetPath, promptContent, 'utf-8');
    const msg = `Generated system prompt written to ${targetPath}`;
    writer.line(msg);
    return { handled: true, ok: true, output: [targetPath, msg], error: null };
  }

  writer.line(promptContent);
  return { handled: true, ok: true, output: [promptContent], error: null };
}
