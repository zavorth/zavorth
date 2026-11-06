import type {
  CommandExecutionParams,
} from '../descriptor/CommandDescriptorContract.js';
import type { CliExecutionResult } from '../ZavorthCliContract.js';
import { SkinEngine } from './SkinEngine.js';
import { TerminalPanel } from '../presentation/TerminalPanel.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';

export async function handleZavorthSkinCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const isJson = Boolean(flags.json);
  const action = String(args[0] || 'list').trim().toLowerCase();

  switch (action) {
    case 'list': {
      const skins = SkinEngine.listAvailableSkins();
      const current = SkinEngine.getActiveSkin().name;

      if (isJson) {
        const output = JSON.stringify({ active: current, skins }, null, 2);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      const lines: string[] = [];
      lines.push(TerminalTheme.format.bold('Available Zavorth Skins:'));
      for (const skin of skins) {
        const isActive = skin.name === current;
        const marker = isActive ? TerminalTheme.colors.success(' * [ACTIVE] ') : '   ';
        lines.push(`${marker}${TerminalTheme.colors.accent(skin.name.padEnd(16))} ${skin.description || ''}`);
      }
      lines.push('');
      lines.push(TerminalTheme.colors.dim('Use "zavorth skin use <name>" to activate a skin.'));

      const body = lines.join('\n');
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }

    case 'use': {
      const targetName = String(args[1] || '').trim();
      if (!targetName) {
        const msg = 'Please specify a skin name. Example: zavorth skin use default';
        writer.error(TerminalPanel.render(msg, { title: 'Missing Skin Name', type: 'error' }));
        return { ok: false, handled: true, output: [], error: msg };
      }

      const applied = SkinEngine.applySkin(targetName);
      if (!applied) {
        const msg = `Skin "${targetName}" not found. Run "zavorth skin list" to see available skins.`;
        writer.error(TerminalPanel.render(msg, { title: 'Skin Not Found', type: 'error' }));
        return { ok: false, handled: true, output: [], error: msg };
      }

      SkinEngine.saveActiveSkinPreference(targetName);
      const msg = `Skin switched to "${targetName}".`;
      if (isJson) {
        const output = JSON.stringify({ ok: true, active: targetName });
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      writer.line(TerminalPanel.render(msg, { title: 'Skin Applied', type: 'success' }));
      return { ok: true, handled: true, output: [msg], error: null };
    }

    case 'show': {
      const targetName = String(args[1] || SkinEngine.getActiveSkin().name).trim();
      const skin = SkinEngine.loadSkin(targetName);

      if (!skin) {
        const msg = `Skin "${targetName}" not found.`;
        writer.error(TerminalPanel.render(msg, { title: 'Skin Not Found', type: 'error' }));
        return { ok: false, handled: true, output: [], error: msg };
      }

      if (isJson) {
        const output = JSON.stringify(skin, null, 2);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      const lines: string[] = [];
      lines.push(TerminalTheme.format.bold(`Skin: ${skin.name}`));
      lines.push(`Description: ${skin.description || 'N/A'}`);
      lines.push('');
      lines.push(TerminalTheme.format.bold('Colors:'));
      if (skin.colors) {
        for (const [k, v] of Object.entries(skin.colors)) {
          lines.push(`  ${k.padEnd(16)}: ${v}`);
        }
      }
      lines.push('');
      lines.push(TerminalTheme.format.bold('Branding:'));
      if (skin.branding) {
        for (const [k, v] of Object.entries(skin.branding)) {
          lines.push(`  ${k.padEnd(16)}: ${v}`);
        }
      }

      const body = lines.join('\n');
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }

    default: {
      const msg = `Unknown skin action "${action}". Supported actions: list, use, show.`;
      writer.error(TerminalPanel.render(msg, { title: 'Invalid Action', type: 'warning' }));
      return { ok: false, handled: true, output: [], error: msg };
    }
  }
}
