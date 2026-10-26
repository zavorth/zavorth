import { ZavorthJsonSchemaRepairService } from '../../../../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService';

describe('ZavorthJsonSchemaRepairService', () => {
  let service: ZavorthJsonSchemaRepairService;

  beforeEach(() => {
    service = new ZavorthJsonSchemaRepairService();
  });

  it('should parse valid JSON objects directly without modification', () => {
    const validJson = '{"action":"create_task","priority":"HIGH"}';
    const res = service.parseSafe<{ action: string; priority: string }>(validJson);

    expect(res.success).toBe(true);
    expect(res.repaired).toBe(false);
    expect(res.data?.action).toBe('create_task');
    expect(res.data?.priority).toBe('HIGH');
  });

  it('should repair trailing commas and unclosed braces deterministically', () => {
    const malformedJson = '{"action":"move_task","taskId":"task-1",}';
    const res = service.parseSafe<{ action: string; taskId: string }>(malformedJson);

    expect(res.success).toBe(true);
    expect(res.repaired).toBe(true);
    expect(res.data?.action).toBe('move_task');
    expect(res.data?.taskId).toBe('task-1');

    const unclosedJson = '{"action":"impact_analysis","filePath":"src/auth.ts"';
    const res2 = service.parseSafe<{ action: string; filePath: string }>(unclosedJson);
    expect(res2.success).toBe(true);
    expect(res2.data?.filePath).toBe('src/auth.ts');
  });

  it('should extract and repair embedded JSON objects from free-form reasoning text', () => {
    const mixedText = `
I have concluded my analysis. Let's invoke the tool:
\`\`\`json
{
  "action": "check",
  "filePath": "src/index.ts",
}
\`\`\`
Hope this helps!
`;

    const res = service.parseSafe<{ action: string; filePath: string }>(mixedText);
    expect(res.success).toBe(true);
    expect(res.data?.action).toBe('check');
    expect(res.data?.filePath).toBe('src/index.ts');
  });

  it('should gracefully return fallback when text contains no JSON', () => {
    const noJson = 'Just regular conversation with no structured tools.';
    const res = service.parseSafe(noJson, { defaultAction: 'none' });

    expect(res.success).toBe(false);
    expect(res.data).toEqual({ defaultAction: 'none' });
  });

  it('should escape lone backslashes from model output (Windows paths)', () => {
    const windowsJson = '{"tool": "read_file", "arguments": {"path": "C:\\Users\\e2e\\seed\\alpha.txt"}}';
    const res = service.parseSafe<{ tool: string; arguments: { path: string } }>(windowsJson);

    expect(res.success).toBe(true);
    expect(res.data?.tool).toBe('read_file');
    expect(res.data?.arguments.path).toBe('C:\\Users\\e2e\\seed\\alpha.txt');
  });

  it('should preserve valid escape sequences while repairing lone backslashes', () => {
    const mixed = '{"a": "tab\\there", "b": "C:\\x"}';
    const res = service.parseSafe<{ a: string; b: string }>(mixed);

    expect(res.success).toBe(true);
    expect(res.data?.a).toBe('tab\there');
    expect(res.data?.b).toBe('C:\\x');
  });

  it('should repair single-quoted keys and values from Python/local models (16.2.1)', () => {
    const pythonJson = "{'tool': 'web_search', 'arguments': {'query': 'zavorth 2.0 release'}}";
    const res = service.parseSafe<{ tool: string; arguments: { query: string } }>(pythonJson);

    expect(res.success).toBe(true);
    expect(res.repaired).toBe(true);
    expect(res.data?.tool).toBe('web_search');
    expect(res.data?.arguments.query).toBe('zavorth 2.0 release');
  });

  it('should convert unquoted Python literals True, False, None to JSON equivalents (16.2.1)', () => {
    const raw = '{"enabled": True, "dryRun": False, "metadata": None}';
    const res = service.parseSafe<{ enabled: boolean; dryRun: boolean; metadata: unknown }>(raw);

    expect(res.success).toBe(true);
    expect(res.repaired).toBe(true);
    expect(res.data?.enabled).toBe(true);
    expect(res.data?.dryRun).toBe(false);
    expect(res.data?.metadata).toBeNull();
  });

  it('should insert missing commas between adjacent object properties (16.2.1)', () => {
    const raw = '{"action": "create" "target": "file.txt" "overwrite": true}';
    const res = service.parseSafe<{ action: string; target: string; overwrite: boolean }>(raw);

    expect(res.success).toBe(true);
    expect(res.repaired).toBe(true);
    expect(res.data?.action).toBe('create');
    expect(res.data?.target).toBe('file.txt');
    expect(res.data?.overwrite).toBe(true);
  });
});
