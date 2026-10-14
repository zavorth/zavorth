import fs from 'fs';
import path from 'path';
import { logger } from '../../../../logger.js';
import type {
  ChangeSetManifest,
  FilePreviewArtifact,
  GoalPreviewChange,
  PreviewArtifact,
} from './SelfModificationCommandTypes.js';

type SelfModificationArtifactStoreOptions = {
  previewDir: string;
  goalPreviewDir: string;
  historyDir: string;
};

export class SelfModificationArtifactStore {
  private readonly previewDir: string;
  private readonly goalPreviewDir: string;
  private readonly historyDir: string;

  constructor(options: SelfModificationArtifactStoreOptions) {
    this.previewDir = options.previewDir;
    this.goalPreviewDir = options.goalPreviewDir;
    this.historyDir = options.historyDir;
  }

  public ensureDirectories(extraDirectories: string[] = []): void {
    for (const directory of [this.previewDir, this.goalPreviewDir, this.historyDir, ...extraDirectories]) {
      fs.mkdirSync(directory, { recursive: true });
    }
  }

  public writeShadowWorkspace(shadowWorkspaceDir: string, changes: GoalPreviewChange[]): void {
    fs.mkdirSync(shadowWorkspaceDir, { recursive: true });
    for (const change of changes) {
      const targetPath = path.join(shadowWorkspaceDir, change.relativePath);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, change.generatedContent, 'utf8');
    }
  }

  public writePreviewArtifact(artifact: PreviewArtifact): void {
    fs.writeFileSync(
      this.getPreviewArtifactPath(artifact.previewId, artifact.kind),
      JSON.stringify(artifact, null, 2),
      'utf8',
    );
  }

  public readPreviewArtifact(previewId: string): PreviewArtifact | null {
    const filePreviewPath = this.getPreviewArtifactPath(previewId, 'file');
    if (fs.existsSync(filePreviewPath)) {
      return JSON.parse(fs.readFileSync(filePreviewPath, 'utf8')) as FilePreviewArtifact;
    }

    for (const kind of ['goal', 'multi'] as const) {
      const p = this.getPreviewArtifactPath(previewId, kind);
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf8')) as ChangeSetManifest;
      }
    }

    return null;
  }

  public deletePreviewArtifact(previewId: string, kind: 'file' | 'goal' | 'multi'): void {
    const artifactPath = this.getPreviewArtifactPath(previewId, kind);
    if (fs.existsSync(artifactPath)) {
      fs.unlinkSync(artifactPath);
    }
  }

  public tryDeletePreviewArtifact(previewId: string, kind: 'file' | 'goal' | 'multi'): void {
    try {
      this.deletePreviewArtifact(previewId, kind);
    } catch (error: unknown) {
      // Residual artifact must not invalidate apply success.
      logger.warn('[Self Modification Artifact Store] file cleanup failed', error);
    }
  }

  public getPreviewArtifactPath(previewId: string, kind: 'file' | 'goal' | 'multi'): string {
    const baseDir = kind === 'file' ? this.previewDir : this.goalPreviewDir;
    const suffix = kind === 'multi' ? `${previewId}.multi.json` : `${previewId}.json`;
    return path.join(baseDir, suffix);
  }

  public getHistoryArtifactPath(changeId: string): string {
    return path.join(this.historyDir, `${changeId}.json`);
  }

  /** Rollback receipts live in the same history dir, namespaced to never collide with apply receipts. */
  public getRollbackArtifactPath(changeId: string): string {
    return path.join(this.historyDir, `rollback-${changeId}.json`);
  }
}
