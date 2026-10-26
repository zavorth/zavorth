export class PeerToolMirrorService {
  private mirrors: Map<string, Record<string, unknown>> = new Map();
  private projectRoot: string;

  constructor({ projectRoot }: { projectRoot: string }) {
    this.projectRoot = projectRoot;
  }

  writeMirror(record: Record<string, unknown>) {
    const tools = ((record.surface as Record<string, unknown> | undefined)?.tools as Array<Record<string, unknown>> || []).map((tool: Record<string, unknown>) => ({
      ...tool,
      executionBackend: `peer:${record.linkId}`,
    }));
    const result = { ...record, tools };
    this.mirrors.set(record.linkId, result);
    return result;
  }

  loadAllToolDefinitions() {
    const defs: Array<Record<string, unknown>> = [];
    for (const record of this.mirrors.values()) {
      for (const tool of record.tools || []) {
        defs.push(tool);
      }
    }
    return defs;
  }

  mergeIntoRegistry(reg: Map<string, Record<string, unknown>>) {
    const added: Array<Record<string, unknown>> = [];
    for (const record of this.mirrors.values()) {
      for (const tool of record.tools || []) {
        if (!reg.has(tool.name)) {
          reg.set(tool.name, tool);
          added.push(tool);
        }
      }
    }
    return { added };
  }
}
