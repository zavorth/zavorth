export type HunkOperation = 'modify' | 'create' | 'delete' | 'execute';

export class SecurityHunk {
  public constructor(
    public readonly hunkId: string,
    public readonly targetPath: string,
    public readonly operation: HunkOperation,
    public readonly patch: string,
    public readonly additions: number,
    public readonly deletions: number,
  ) {}

  public isDestructive(): boolean {
    return this.operation === 'delete' || this.deletions > 50;
  }
}
