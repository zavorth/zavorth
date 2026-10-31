import type { IPrismTemplateRepository } from '../../../domain/surface/contracts/IPrismTemplateRepository.js';

export interface PrismPromptOptions {
  /** If true, includes condensed usage examples for each template. Default: true */
  readonly includeExamples?: boolean;
  /** Custom guidance header or additional instructions. */
  readonly customGuidance?: string;
}

export class PrismPromptGenerator {
  /**
   * Generates a concise system prompt instruction advising the model on available templates,
   * achieving 60-70% token reduction over verbose HTML output while retaining universal HTML capabilities.
   */
  public static generatePrompt(
    repository: IPrismTemplateRepository,
    options: PrismPromptOptions = {},
  ): string {
    const templates = repository.listTemplates();
    const includeExamples = options.includeExamples ?? true;

    const lines: string[] = [
      '### Universal Morphic Surface (PrismUI) Capabilities',
      '',
      'You have access to the `zavorth_show_widget` tool to present interactive, live visual interfaces to the user.',
      '',
      '#### Preferred Path: Native Macro-Templates (60-70% Token Savings)',
      'Whenever possible, pass `template: "<template_id>"` and provide the structured data payload under `report: { ... }`.',
      'The engine automatically rehydrates these into rich, reactive, accessible micro-frontends with built-in theme support.',
      '',
      'Available Native Templates:',
    ];

    for (const t of templates) {
      lines.push(`- **${t.id}** (${t.name}, category: \`${t.category}\`): ${t.description}`);
      lines.push(`  - Signature: \`${t.promptSignature}\``);
      lines.push(`  - Default size: \`${t.defaultSize}\``);
    }

    if (includeExamples) {
      lines.push('');
      lines.push('#### Macro-Template Quick Examples:');
      lines.push('1. **Metric Card**:');
      lines.push('   `zavorth_show_widget({ title: "CPU Load", template: "metric-card", report: { label: "CPU", value: "85%", trend: "+5%", trendDirection: "up", status: "warning" } })`');
      lines.push('2. **Data Table**:');
      lines.push('   `zavorth_show_widget({ title: "Active Nodes", template: "data-table", report: { columns: [{ key: "id", label: "Node" }, { key: "status", label: "Status" }], rows: [{ id: "node-1", status: "online" }] } })`');
      lines.push('3. **Chart View**:');
      lines.push('   `zavorth_show_widget({ title: "Ingress", template: "chart-view", report: { chartType: "line", labels: ["10:00", "11:00"], datasets: [{ label: "MB/s", data: [45, 92] }] } })`');
    }

    lines.push('');
    lines.push('#### Universal Arbitrary HTML/CSS/JS (Total Freedom)');
    lines.push('If the requested UI does not fit any existing template (e.g. 3D WebGL scenes, interactive games, custom diagrams),');
    lines.push('you can generate arbitrary standard HTML/CSS/JS in `widget_code` inside the sandboxed iframe.');
    lines.push('Use modern CSS variables (`var(--bg)`, `var(--text)`, `var(--accent)`), keep scripts secure, and emit responsive layouts.');

    if (options.customGuidance) {
      lines.push('');
      lines.push(options.customGuidance);
    }

    return lines.join('\n');
  }
}
