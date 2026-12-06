import path from 'node:path';

export interface FileReadRange {
  readonly startLine: number;
  readonly endLine: number;
}

export interface ReadCoverageRecord {
  readonly normalizedPath: string;
  readonly fullRead: boolean;
  readonly totalLines: number | null;
  readonly ranges: readonly FileReadRange[];
  readonly contentFingerprint: string | null;
  readonly recordedAtMs: number;
}

export interface WriteGuardResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

/**
 * Prevents blind overwrites by tracking which existing files have been fully
 * read within the active task scope before allowing destructive writes or edits.
 */
export class ReadCoverageGuard {
  private readonly recordsByTask = new Map<string, Map<string, ReadCoverageRecord>>();

  private normalize(filePath: string): string {
    return path.resolve(filePath).replace(/\\/g, '/').toLowerCase();
  }

  private getTaskMap(taskId: string): Map<string, ReadCoverageRecord> {
    let taskMap = this.recordsByTask.get(taskId);
    if (!taskMap) {
      taskMap = new Map<string, ReadCoverageRecord>();
      this.recordsByTask.set(taskId, taskMap);
    }
    return taskMap;
  }

  public recordFullRead(
    taskId: string,
    filePath: string,
    totalLines?: number,
    contentFingerprint?: string,
  ): void {
    const normalizedPath = this.normalize(filePath);
    const taskMap = this.getTaskMap(taskId);
    taskMap.set(normalizedPath, {
      normalizedPath,
      fullRead: true,
      totalLines: totalLines ?? null,
      ranges: totalLines ? [{ startLine: 1, endLine: totalLines }] : [],
      contentFingerprint: contentFingerprint ?? null,
      recordedAtMs: Date.now(),
    });
  }

  public recordLineRangeRead(
    taskId: string,
    filePath: string,
    startLine: number,
    endLine: number,
    totalLines: number,
    contentFingerprint?: string,
  ): void {
    const normalizedPath = this.normalize(filePath);
    const taskMap = this.getTaskMap(taskId);
    const existing = taskMap.get(normalizedPath);
    const mergedRanges = this.mergeRanges([
      ...(existing?.ranges ?? []),
      { startLine: Math.max(1, startLine), endLine: Math.min(totalLines, endLine) },
    ]);
    const coversAll =
      totalLines > 0 &&
      mergedRanges.length === 1 &&
      mergedRanges[0]!.startLine <= 1 &&
      mergedRanges[0]!.endLine >= totalLines;

    taskMap.set(normalizedPath, {
      normalizedPath,
      fullRead: existing?.fullRead || coversAll,
      totalLines,
      ranges: mergedRanges,
      contentFingerprint: contentFingerprint ?? existing?.contentFingerprint ?? null,
      recordedAtMs: Date.now(),
    });
  }

  public invalidateIfStale(taskId: string, filePath: string, currentFingerprint: string): boolean {
    const normalizedPath = this.normalize(filePath);
    const taskMap = this.recordsByTask.get(taskId);
    const existing = taskMap?.get(normalizedPath);
    if (!existing || !existing.contentFingerprint) return false;
    if (existing.contentFingerprint !== currentFingerprint) {
      taskMap?.delete(normalizedPath);
      return true;
    }
    return false;
  }

  public assertSafeToWrite(
    taskId: string,
    filePath: string,
    fileExists: boolean,
  ): WriteGuardResult {
    if (!fileExists) {
      return { allowed: true };
    }
    const normalizedPath = this.normalize(filePath);
    const record = this.recordsByTask.get(taskId)?.get(normalizedPath);
    if (!record) {
      return {
        allowed: false,
        reason: `Read-coverage violation: "${filePath}" exists and has not been read in task "${taskId}". Read the file before modifying it.`,
      };
    }
    if (!record.fullRead) {
      return {
        allowed: false,
        reason: `Read-coverage violation: "${filePath}" was only partially read in task "${taskId}". Complete reading the file before overwriting it.`,
      };
    }
    return { allowed: true };
  }

  public clearTask(taskId: string): void {
    this.recordsByTask.delete(taskId);
  }

  private mergeRanges(ranges: readonly FileReadRange[]): FileReadRange[] {
    if (ranges.length === 0) return [];
    const sorted = [...ranges].sort((a, b) => a.startLine - b.startLine);
    const merged: FileReadRange[] = [sorted[0]!];
    for (let i = 1; i < sorted.length; i += 1) {
      const current = sorted[i]!;
      const last = merged[merged.length - 1]!;
      if (current.startLine <= last.endLine + 1) {
        merged[merged.length - 1] = {
          startLine: last.startLine,
          endLine: Math.max(last.endLine, current.endLine),
        };
      } else {
        merged.push(current);
      }
    }
    return merged;
  }
}
