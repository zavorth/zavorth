import fs from 'node:fs';
import path from 'node:path';

export interface ClarificationDecisionEntry {
  readonly topic: string;
  readonly questions: readonly { readonly prompt: string; readonly answer: string }[];
  readonly decidedAtIso?: string;
}

function slugifyTopic(topic: string): string {
  return (
    String(topic || 'decision')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'decision'
  );
}

/**
 * Persists pre-execution clarification (/grill-me / ask_user) answers as
 * human-readable Markdown under `.zavorth/decisions/` and indexes them in
 * `.zavorth/MEMORY.md` so decisions survive across turns and sessions.
 */
export class ClarificationDecisionStore {
  private readonly workspaceRoot: string;

  constructor(workspaceRoot: string = process.cwd()) {
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  public saveDecision(entry: ClarificationDecisionEntry): {
    readonly decisionPath: string;
    readonly memoryIndexPath: string;
  } {
    const decisionsDir = path.join(this.workspaceRoot, '.zavorth', 'decisions');
    fs.mkdirSync(decisionsDir, { recursive: true });

    const slug = slugifyTopic(entry.topic);
    const decidedAt = entry.decidedAtIso || new Date().toISOString();
    const decisionPath = path.join(decisionsDir, `${slug}.md`);

    const lines: string[] = [
      `# Decision: ${entry.topic}`,
      '',
      `Recorded: ${decidedAt}`,
      '',
      ...entry.questions.flatMap((q, idx) => [
        `## ${idx + 1}. ${q.prompt}`,
        '',
        `- Answer: ${q.answer}`,
        '',
      ]),
    ];

    fs.writeFileSync(decisionPath, lines.join('\n'), 'utf8');

    const memoryIndexPath = path.join(this.workspaceRoot, '.zavorth', 'MEMORY.md');
    const existing = fs.existsSync(memoryIndexPath)
      ? fs.readFileSync(memoryIndexPath, 'utf8')
      : '# Project Memory Index\n\n';
    const refLine = `- [${entry.topic}](./decisions/${slug}.md) (${decidedAt})`;
    if (!existing.includes(`./decisions/${slug}.md`)) {
      fs.writeFileSync(memoryIndexPath, `${existing.trimEnd()}\n${refLine}\n`, 'utf8');
    }

    return { decisionPath, memoryIndexPath };
  }

  public listDecisions(): string[] {
    const decisionsDir = path.join(this.workspaceRoot, '.zavorth', 'decisions');
    if (!fs.existsSync(decisionsDir)) return [];
    return fs
      .readdirSync(decisionsDir)
      .filter((file) => file.endsWith('.md'))
      .map((file) => path.join(decisionsDir, file));
  }
}
