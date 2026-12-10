import fs from 'node:fs';
import path from 'node:path';
import type { CliExecutionResult } from '../ZavorthCliContract.js';
import type { CommandExecutionParams } from '../descriptor/CommandDescriptorContract.js';
import { PrismTemplateCatalog } from '../../../domain/surface/infrastructure/templates/PrismTemplateCatalog.js';
import { createPrismStateBridgeScript } from '../../../domain/surface/infrastructure/templates/prismStateBridgeScript.js';
import { logger } from '../../../logger.js';

export interface WidgetScaffoldOptions {
  name: string;
  template?: string;
  outputDir: string;
  isGlobal?: boolean;
}

export function generateWidgetScaffoldHtml(options: WidgetScaffoldOptions): string {
  const name = options.name.trim();
  const templateId = options.template?.trim();
  const catalog = PrismTemplateCatalog.getInstance();

  let bodyContent = `
  <div class="widget-container">
    <h2>${name}</h2>
    <p>Custom PrismUI Widget</p>
    <div id="app"></div>
  </div>`;
  let customCss = `
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 16px;
      color: #e6edf3;
      background: #0d1117;
    }
    .widget-container {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }`;
  let customJs = `
    // Initial state setup
    window.addEventListener('DOMContentLoaded', () => {
      const state = window.ZavorthState?.get() || {};
      console.log('Widget mounted with state:', state);
    });`;

  if (templateId && catalog.hasTemplate(templateId)) {
    try {
      const sampleProps: Record<string, unknown> = {
        title: name,
        label: name,
        value: 100,
        columns: [{ key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }],
        rows: [{ id: '1', name: 'Sample Item' }],
        items: [{ title: 'Started', timestamp: new Date().toISOString() }],
        fields: [{ id: 'input_field', label: 'Sample Field', type: 'text' }],
        series: [{ name: 'Metric', data: [{ x: 'Jan', y: 10 }] }],
      };
      const expanded = catalog.expand(templateId, {
        title: name,
        props: sampleProps,
      });
      bodyContent = expanded.html;
      customCss = expanded.css;
      customJs = `${expanded.jsFunctions}\n${expanded.jsExpressions.join('\n')}`;
    } catch (error) { logger.debug('Keep clean fallback default', error); }
  }

  const bridgeScript = createPrismStateBridgeScript({
    widgetId: `widget_${name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`,
    sessionId: 'session_default',
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: https: 'unsafe-inline' 'unsafe-eval';">
  <title>${name}</title>
  <style>
${customCss}
  </style>
  <script>
${bridgeScript}
  </script>
</head>
<body>
${bodyContent}
  <script>
${customJs}
  </script>
</body>
</html>
`.trim();
}

export async function handleWidgetScaffoldCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args = [], flags, writer } = params;

  let name = '';
  let template: string | undefined;
  let outputDir = './widgets';
  let isGlobal = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === '--name' || arg === '-n') && args[i + 1]) {
      name = args[i + 1];
      i++;
    } else if (arg.startsWith('--name=')) {
      name = arg.split('=')[1];
    } else if ((arg === '--template' || arg === '-t') && args[i + 1]) {
      template = args[i + 1];
      i++;
    } else if (arg.startsWith('--template=')) {
      template = arg.split('=')[1];
    } else if ((arg === '--output' || arg === '-o') && args[i + 1]) {
      outputDir = args[i + 1];
      i++;
    } else if (arg.startsWith('--output=')) {
      outputDir = arg.split('=')[1];
    } else if (arg === '--global') {
      isGlobal = true;
    } else if (!name && !arg.startsWith('-') && arg !== 'scaffold') {
      name = arg;
    }
  }

  const rawFlags = flags as Record<string, unknown>;
  if (rawFlags.name && typeof rawFlags.name === 'string') {
    name = rawFlags.name;
  }
  if (rawFlags.template && typeof rawFlags.template === 'string') {
    template = rawFlags.template;
  }
  if (rawFlags.output && typeof rawFlags.output === 'string') {
    outputDir = rawFlags.output;
  }
  if (rawFlags.global) {
    isGlobal = true;
  }

  if (!name) {
    const errorMsg = 'Missing required widget name. Usage: zavorth widget scaffold --name <widget-name> [--template <template>]';
    writer.line(errorMsg);
    return { handled: true, ok: false, output: [errorMsg], error: errorMsg };
  }

  const targetDirectory = isGlobal
    ? path.resolve(process.cwd(), 'src/infrastructure/canvas/templates')
    : path.resolve(process.cwd(), outputDir);

  if (!fs.existsSync(targetDirectory)) {
    fs.mkdirSync(targetDirectory, { recursive: true });
  }

  const sanitizedFileName = `${name.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.widget.html`;
  const targetFilePath = path.join(targetDirectory, sanitizedFileName);

  const fileContent = generateWidgetScaffoldHtml({
    name,
    template,
    outputDir: targetDirectory,
    isGlobal,
  });

  fs.writeFileSync(targetFilePath, fileContent, 'utf-8');

  const successMessage = `Scaffolded PrismUI widget "${name}" at ${targetFilePath}`;
  writer.line(successMessage);

  return {
    handled: true,
    ok: true,
    output: [targetFilePath, successMessage],
    error: null,
  };
}
