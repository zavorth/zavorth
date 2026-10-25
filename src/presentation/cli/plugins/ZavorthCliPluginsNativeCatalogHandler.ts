import {
  render,
  readFlag,
} from '../ZavorthCliSharedHelpers.js';
import { PluginCatalogService } from '../../../domain/ecosystem/plugins/PluginCatalogService.js';
import { PluginInstallService, PluginInstallError } from '../../../domain/ecosystem/plugins/PluginInstallService.js';

type CliResult = { exitCode: number; output: string };

const HELP_LINES = [
  'Zavorth native catalogue (bundled first-party catalog, F2 services):',
  '  native-catalog [list] [query]   List curated entries (optional text filter)',
  '  native-catalog show <id>        Entry detail',
  '  native-catalog preview <id>     Trust plan preview (no disk write)',
  '  native-catalog install <id> --consent   Install via governed pipeline',
];

export function isPluginsNativeCatalogAction(action: string): boolean {
  return action === 'native-catalog' || action === 'ncat';
}

export async function handlePluginsNativeCatalog(root: string, args: string[]): Promise<CliResult> {
  const catalog = new PluginCatalogService({ projectRoot: root });
  const installer = new PluginInstallService({ projectRoot: root });

  // args[0] is the namespace action; sub-action follows.
  const subAction = String(args[1] || 'list').trim().toLowerCase();
  const idPositional = args[2] && !args[2].startsWith('-') ? args[2] : '';
  const id = String(idPositional || readFlag(args, 'id') || '').trim();

  if (subAction === 'help' || subAction === '--help' || subAction === '-h') {
    return render(args, 'Zavorth native catalog', HELP_LINES, { ok: true, commands: HELP_LINES });
  }

  if (subAction === 'list') {
    const positional = args[2] && !args[2].startsWith('--') ? args[2] : '';
    const query = String(readFlag(args, 'query') || positional).trim().toLowerCase();
    const entries = catalog
      .read()
      .entries.filter((entry) =>
        query ? JSON.stringify(entry).toLowerCase().includes(query) : true,
      );

    const lines = entries.length
      ? entries.map(
          (entry) =>
            `  ${entry.id}  v${entry.version}  [${entry.category || 'n/a'}]  ${entry.name} — ${entry.summary}`,
        )
      : ['No curated entries matched.'];
    return render(args, 'Zavorth native catalog', lines, {
      ok: true,
      count: entries.length,
      entries,
    });
  }

  if (subAction === 'show') {
    if (!id) {
      return render(args, 'Zavorth native catalog', ['Usage: zavorth plugin native-catalog show <id>'], {
        ok: false,
      });
    }
    const entry = catalog.getById(id);
    if (!entry) {
      return render(args, 'Zavorth native catalog', [`Catalog entry not found: ${id}`], {
        ok: false,
        id,
      });
    }
    const lines = [
      `  id:       ${entry.id}`,
      `  name:     ${entry.name}`,
      `  version:  ${entry.version}`,
      `  tier:     ${entry.tier || 'n/a'}`,
      `  category: ${entry.category || 'n/a'}`,
      `  source:   ${entry.source}`,
      `  hash:     ${entry.hash || 'none'}`,
      `  tags:     ${entry.tags.join(', ') || 'none'}`,
      `  summary:  ${entry.summary}`,
    ];
    return render(args, `Zavorth native catalog: ${entry.id}`, lines, { ok: true, entry });
  }

  if (subAction === 'preview') {
    if (!id) {
      return render(args, 'Zavorth native catalog', ['Usage: zavorth plugin native-catalog preview <id>'], {
        ok: false,
      });
    }
    try {
      const preview = installer.preview({ kind: 'catalog', id });
      const lines = [
        `  status:   ${preview.ok ? 'installable' : 'blocked by trust plan'}`,
        `  name:     ${preview.name}`,
        ...preview.notes.map((note) => `  ${note}`),
        ...preview.warnings.map((warning) => `  warning: ${warning}`),
      ];
      return render(args, `Zavorth native catalog preview: ${id}`, lines, {
        ok: preview.ok,
        preview,
      });
    } catch (error) {
      return render(args, 'Zavorth native catalog', [`Preview failed: ${messageOf(error)}`], {
        ok: false,
        id,
      });
    }
  }

  if (subAction === 'install') {
    if (!id) {
      return render(args, 'Zavorth native catalog', ['Usage: zavorth plugin native-catalog install <id> --consent'], {
        ok: false,
      });
    }
    const hasConsent = args.includes('--consent') || args.includes('--yes') || args.includes('-y');
    if (!hasConsent) {
      return render(
        args,
        'Zavorth native catalog',
        [
          'Consent required — no install performed.',
          `Re-run: zavorth plugin native-catalog install ${id} --consent`,
        ],
        { ok: false, consentRequired: true, id },
      );
    }
    try {
      const result = await installer.install({ kind: 'catalog', id }, { consent: true });
      const lines = [
        result.ok ? `Installed catalog plugin: ${result.name}` : `Install did not apply: ${result.name}`,
        ...result.notes.map((note) => `  ${note}`),
        ...result.warnings.map((warning) => `  warning: ${warning}`),
      ];
      return render(args, 'Zavorth native catalog', lines, { ok: result.ok, result });
    } catch (error) {
      return render(args, 'Zavorth native catalog', [`Install failed: ${messageOf(error)}`], {
        ok: false,
        id,
      });
    }
  }

  return render(args, 'Zavorth native catalog', [`Unknown action: ${subAction}`, ...HELP_LINES], {
    ok: false,
    commands: HELP_LINES,
  });
}

function messageOf(error: unknown): string {
  if (error instanceof PluginInstallError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
