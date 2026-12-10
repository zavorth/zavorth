import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface IsolatedAgentProfile {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  readonly soulMarkdown: string;
  readonly skills: readonly string[];
  readonly mcps: readonly string[];
  readonly updatedAt: number;
}

export interface DmPairingRequest {
  readonly id: string;
  readonly channel: string;
  readonly senderId: string;
  readonly senderLabel: string;
  readonly code: string;
  readonly status: 'pending' | 'approved' | 'revoked';
  readonly createdAt: number;
}

export interface DetectedCliRuntime {
  readonly id: string;
  readonly command: string;
  readonly installed: boolean;
  readonly resolvedPath?: string;
}

export interface ApprovalRuleBacktestResult {
  readonly evaluated: number;
  readonly wouldAutoApprove: number;
  readonly wouldAsk: number;
  readonly wouldDeny: number;
}

const DEFAULT_AGENT_CLIS: readonly { readonly id: string; readonly command: string }[] = [
  { id: 'opencode', command: 'opencode' },
  { id: 'hermes', command: 'hermes' },
  { id: 'ollama', command: 'ollama' },
  { id: 'git', command: 'git' },
  { id: 'node', command: 'node' },
];

function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function sanitizeProfileId(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'default';
}

export class AgentProfilesAndCliService {
  private readonly workspaceRoot: string;
  private readonly dataDir: string;

  constructor(workspaceRoot: string, dataDir: string) {
    this.workspaceRoot = workspaceRoot;
    this.dataDir = dataDir;
  }

  private getProfilesRoot(): string {
    return path.join(this.dataDir, 'profiles');
  }

  private getPairingFile(): string {
    return path.join(this.dataDir, 'desktop-state', 'dm-pairing-queue.json');
  }

  public listIsolatedProfiles(): readonly IsolatedAgentProfile[] {
    const root = this.getProfilesRoot();
    if (!fs.existsSync(root)) return [];
    const results: IsolatedAgentProfile[] = [];
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const cfgPath = path.join(root, entry.name, 'config.json');
      const soulPath = path.join(root, entry.name, 'SOUL.md');
      if (!fs.existsSync(cfgPath)) continue;
      const cfg = readJsonSafe<Partial<IsolatedAgentProfile>>(cfgPath, {});
      const soul = fs.existsSync(soulPath) ? fs.readFileSync(soulPath, 'utf8') : '';
      results.push({
        id: entry.name,
        name: cfg.name ?? entry.name,
        model: cfg.model ?? 'auto',
        soulMarkdown: soul,
        skills: Array.isArray(cfg.skills) ? cfg.skills : [],
        mcps: Array.isArray(cfg.mcps) ? cfg.mcps : [],
        updatedAt: cfg.updatedAt ?? Date.now(),
      });
    }
    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public saveIsolatedProfile(input: {
    readonly id: string;
    readonly name: string;
    readonly model: string;
    readonly soulMarkdown: string;
    readonly skills: readonly string[];
    readonly mcps: readonly string[];
  }): IsolatedAgentProfile {
    const id = sanitizeProfileId(input.id);
    const dir = path.join(this.getProfilesRoot(), id);
    fs.mkdirSync(path.join(dir, 'memories'), { recursive: true });
    const record: IsolatedAgentProfile = {
      id,
      name: input.name.trim() || id,
      model: input.model.trim() || 'auto',
      soulMarkdown: input.soulMarkdown,
      skills: [...input.skills],
      mcps: [...input.mcps],
      updatedAt: Date.now(),
    };
    writeJsonAtomic(path.join(dir, 'config.json'), {
      id: record.id,
      name: record.name,
      model: record.model,
      skills: record.skills,
      mcps: record.mcps,
      updatedAt: record.updatedAt,
    });
    fs.writeFileSync(path.join(dir, 'SOUL.md'), record.soulMarkdown, 'utf8');
    return record;
  }

  public cloneIsolatedProfile(sourceId: string, targetId: string): IsolatedAgentProfile | null {
    const src = this.listIsolatedProfiles().find((p) => p.id === sanitizeProfileId(sourceId));
    if (!src) return null;
    return this.saveIsolatedProfile({
      id: targetId,
      name: `${src.name} (Clone)`,
      model: src.model,
      soulMarkdown: src.soulMarkdown,
      skills: src.skills,
      mcps: src.mcps,
    });
  }

  public readSkillMarkdown(skillName: string): { readonly name: string; readonly content: string } | null {
    const safeName = sanitizeProfileId(skillName);
    const skillPath = path.join(this.workspaceRoot, 'skills', safeName, 'SKILL.md');
    if (!fs.existsSync(skillPath)) return null;
    return { name: safeName, content: fs.readFileSync(skillPath, 'utf8') };
  }

  public saveSkillMarkdown(skillName: string, content: string): { readonly name: string; readonly path: string } {
    const safeName = sanitizeProfileId(skillName);
    const dir = path.join(this.workspaceRoot, 'skills', safeName);
    fs.mkdirSync(dir, { recursive: true });
    const skillPath = path.join(dir, 'SKILL.md');
    fs.writeFileSync(skillPath, content, 'utf8');
    return { name: safeName, path: skillPath };
  }

  public listDmPairingRequests(): readonly DmPairingRequest[] {
    return readJsonSafe<DmPairingRequest[]>(this.getPairingFile(), []);
  }

  public upsertDmPairingRequest(req: Omit<DmPairingRequest, 'createdAt'>): readonly DmPairingRequest[] {
    const existing = this.listDmPairingRequests();
    const next: DmPairingRequest[] = [
      { ...req, createdAt: Date.now() },
      ...existing.filter((item) => item.id !== req.id),
    ];
    writeJsonAtomic(this.getPairingFile(), next);
    return next;
  }

  public decideDmPairing(id: string, decision: 'approved' | 'revoked'): readonly DmPairingRequest[] {
    const existing = this.listDmPairingRequests();
    const next = existing.map((item) => (item.id === id ? { ...item, status: decision } : item));
    writeJsonAtomic(this.getPairingFile(), next);
    return next;
  }

  public async probeInstalledClis(
    extraClis: readonly { readonly id: string; readonly command: string }[] = [],
  ): Promise<readonly DetectedCliRuntime[]> {
    const lookupCmd = process.platform === 'win32' ? 'where' : 'which';
    const targets = [...DEFAULT_AGENT_CLIS, ...extraClis];
    const checks = targets.map(async (cli): Promise<DetectedCliRuntime> => {
      try {
        const res = await execFileAsync(lookupCmd, [cli.command], {
          timeout: 2_500,
          windowsHide: true,
        });
        const firstLine = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
        return {
          id: cli.id,
          command: cli.command,
          installed: Boolean(firstLine),
          resolvedPath: firstLine,
        };
      } catch {
        return {
          id: cli.id,
          command: cli.command,
          installed: false,
        };
      }
    });
    return Promise.all(checks);
  }

  public backtestApprovalRule(input: {
    readonly allowTools: readonly string[];
    readonly denyTools: readonly string[];
    readonly history: readonly { readonly tool: string }[];
  }): ApprovalRuleBacktestResult {
    const allowSet = new Set(input.allowTools.map((t) => t.trim().toLowerCase()));
    const denySet = new Set(input.denyTools.map((t) => t.trim().toLowerCase()));
    let wouldAutoApprove = 0;
    let wouldAsk = 0;
    let wouldDeny = 0;

    for (const item of input.history) {
      const key = item.tool.trim().toLowerCase();
      if (denySet.has(key)) wouldDeny += 1;
      else if (allowSet.has(key)) wouldAutoApprove += 1;
      else wouldAsk += 1;
    }

    return {
      evaluated: input.history.length,
      wouldAutoApprove,
      wouldAsk,
      wouldDeny,
    };
  }
}
