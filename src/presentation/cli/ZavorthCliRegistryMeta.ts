import path from 'path';
import type { ZavorthCliFlags, ZavorthCliRuntime, CliExecutionResult, CliWriter } from './ZavorthCliContract.js';
import { ZavorthMetaToolsEngine, type MetaResourceKind } from '../../domain/execution/application/ZavorthMetaToolsEngine.js';

type RegistryCommandParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  args: string;
  writer: CliWriter;
};

const USAGE = [
  'Usage:',
  '  zavorth meta create <kind> <name> [--properties <json>]',
  '  zavorth meta modify <id> --properties <json>',
  '  zavorth meta delete <id>',
  '  zavorth meta list [--kind <kind>]',
  '',
  'Supported kinds: block, widget, skill, rule, mcp.',
  'Governed under preview-first mutation standards.',
].join('\n');

const engineInstance = new ZavorthMetaToolsEngine();

export async function handleZavorthCliRegistryMetaCommand(
  params: RegistryCommandParams,
): Promise<CliExecutionResult | null> {
  const { commandName, args, writer } = params;
  if (commandName !== 'meta') {
    return null;
  }

  const parts = args.trim().split(/\s+/).filter(Boolean);
  const action = parts[0];

  if (!action || action === '--help' || action === '-h') {
    writer.write(USAGE);
    return { ok: true, exitCode: 0, stdout: USAGE, stderr: '' };
  }

  if (action === 'create') {
    const kind = parts[1] as MetaResourceKind;
    const name = parts[2];
    if (!kind || !name) {
      writer.write('Error: "meta create" requires both <kind> and <name>.\n' + USAGE);
      return { ok: false, exitCode: 1, stdout: '', stderr: 'Missing arguments for meta create' };
    }
    const result = engineInstance.create({ kind, name });
    writer.write(`[meta:create] Success: ${result.success} | Resource ID: ${result.resource?.id}\n`);
    return { ok: result.success, exitCode: result.success ? 0 : 1, stdout: JSON.stringify(result, null, 2), stderr: '' };
  }

  if (action === 'modify') {
    const id = parts[1];
    if (!id) {
      writer.write('Error: "meta modify" requires <id>.\n' + USAGE);
      return { ok: false, exitCode: 1, stdout: '', stderr: 'Missing id for meta modify' };
    }
    const result = engineInstance.modify({ id, properties: { updatedViaCli: true } });
    writer.write(`[meta:modify] Success: ${result.success} | Version: ${result.resource?.version}\n`);
    return { ok: result.success, exitCode: result.success ? 0 : 1, stdout: JSON.stringify(result, null, 2), stderr: '' };
  }

  if (action === 'delete') {
    const id = parts[1];
    if (!id) {
      writer.write('Error: "meta delete" requires <id>.\n' + USAGE);
      return { ok: false, exitCode: 1, stdout: '', stderr: 'Missing id for meta delete' };
    }
    const result = engineInstance.delete(id);
    writer.write(`[meta:delete] Success: ${result.success} | Deleted ID: ${id}\n`);
    return { ok: result.success, exitCode: result.success ? 0 : 1, stdout: JSON.stringify(result, null, 2), stderr: '' };
  }

  if (action === 'list') {
    const kind = parts[1] as MetaResourceKind | undefined;
    const result = engineInstance.list(kind);
    writer.write(`[meta:list] Total resources: ${result.resources?.length || 0}\n`);
    for (const res of result.resources || []) {
      writer.write(` - [${res.kind}] ${res.name} (${res.id}) v${res.version}\n`);
    }
    return { ok: true, exitCode: 0, stdout: JSON.stringify(result, null, 2), stderr: '' };
  }

  writer.write(`Unknown meta action "${action}".\n` + USAGE);
  return { ok: false, exitCode: 1, stdout: '', stderr: `Unknown meta action ${action}` };
}
