import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { logger } from '../../../../../logger.js';
import type {
  ExtractedVideoFrame,
  IVideoFrameExtractor,
} from '../../domain/ports/IVisionDistillerEngine.js';

export interface FfmpegVideoFrameExtractorOptions {
  ffmpegPath?: string | null;
  tmpBaseDir?: string;
}

export class FfmpegVideoFrameExtractor implements IVideoFrameExtractor {
  private readonly ffmpegPath: string | null;
  private readonly tmpBaseDir: string;

  constructor(options: FfmpegVideoFrameExtractorOptions = {}) {
    this.tmpBaseDir = options.tmpBaseDir || path.join(os.tmpdir(), 'zavorth-video-frames');
    if (!fs.existsSync(this.tmpBaseDir)) {
      try {
        fs.mkdirSync(this.tmpBaseDir, { recursive: true });
      } catch {
        // Ignored if created concurrently
      }
    }

    if (options.ffmpegPath) {
      this.ffmpegPath = options.ffmpegPath;
    } else {
      this.ffmpegPath = this.resolveFfmpeg();
    }
  }

  public isAvailable(): boolean {
    return Boolean(this.ffmpegPath);
  }

  public async extractFrames(
    videoPath: string,
    options: { maxFrames?: number; intervalSeconds?: number; detectSceneChanges?: boolean } = {},
  ): Promise<ExtractedVideoFrame[]> {
    if (!this.ffmpegPath || !fs.existsSync(videoPath)) {
      return [];
    }

    const maxFrames = Math.max(1, Math.min(options.maxFrames ?? 6, 20));
    const interval = Math.max(1, options.intervalSeconds ?? 5);
    const sessionDir = path.join(this.tmpBaseDir, `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    fs.mkdirSync(sessionDir, { recursive: true });

    try {
      const detectSceneChanges = options.detectSceneChanges !== false;
      let frameFiles: string[] = [];

      // 1. First attempt: Intelligent Scene Change Detection
      if (detectSceneChanges) {
        try {
          execFileSync(
            this.ffmpegPath,
            [
              '-y',
              '-i', videoPath,
              '-vf', "select='gt(scene,0.4)',scale=720:-1",
              '-vsync', 'vfr',
              '-frames:v', String(maxFrames),
              path.join(sessionDir, 'scene_%03d.png'),
            ],
            { timeout: 45_000, stdio: 'ignore' },
          );
          frameFiles = fs.readdirSync(sessionDir)
            .filter((f) => f.startsWith('scene_') && f.endsWith('.png'))
            .sort();
        } catch (sceneErr: unknown) {
          logger.warn('[FfmpegExtractor] Scene detection pass failed, will try interval fallback', sceneErr);
        }
      }

      // 2. Fallback: Uniform Interval Sampling if scene cuts didn't yield frames
      if (frameFiles.length === 0) {
        try {
          execFileSync(
            this.ffmpegPath,
            [
              '-y',
              '-i', videoPath,
              '-vf', `fps=1/${interval},scale=720:-1`,
              '-frames:v', String(maxFrames),
              path.join(sessionDir, 'frame_%03d.png'),
            ],
            { timeout: 45_000, stdio: 'ignore' },
          );
          frameFiles = fs.readdirSync(sessionDir)
            .filter((f) => f.startsWith('frame_') && f.endsWith('.png'))
            .sort();
        } catch (intervalErr: unknown) {
          logger.warn('[FfmpegExtractor] Interval sampling failed', intervalErr);
        }
      }

      return frameFiles.map((filename, index) => {
        const fullPath = path.join(sessionDir, filename);
        return {
          timestampSeconds: index * interval,
          frameFilePath: fullPath,
        };
      });
    } catch (err: unknown) {
      logger.warn('[FfmpegExtractor] Frame extraction aborted', err);
      return [];
    }
  }

  public async extractFrameAtTimestamp(
    videoPath: string,
    timestampSeconds: number,
  ): Promise<ExtractedVideoFrame | null> {
    if (!this.ffmpegPath || !fs.existsSync(videoPath)) {
      return null;
    }

    const sessionDir = path.join(this.tmpBaseDir, `probe_${Date.now()}`);
    fs.mkdirSync(sessionDir, { recursive: true });
    const targetFile = path.join(sessionDir, `target_${Math.round(timestampSeconds)}s.png`);

    try {
      execFileSync(
        this.ffmpegPath,
        [
          '-y',
          '-ss', String(Math.max(0, timestampSeconds)),
          '-i', videoPath,
          '-vframes', '1',
          '-vf', 'scale=1080:-1',
          targetFile,
        ],
        { timeout: 30_000, stdio: 'ignore' },
      );

      if (fs.existsSync(targetFile)) {
        return {
          timestampSeconds,
          frameFilePath: targetFile,
        };
      }
      return null;
    } catch (err: unknown) {
      logger.warn(`[FfmpegExtractor] Target frame extraction at ${timestampSeconds}s failed`, err);
      return null;
    }
  }

  private resolveFfmpeg(): string | null {
    // 1. Try ffmpeg-static if installed
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const loaded = require('ffmpeg-static');
      if (typeof loaded === 'string' && loaded && fs.existsSync(loaded)) {
        return loaded;
      }
    } catch {
      // ffmpeg-static not present
    }

    // 2. Try global PATH ffmpeg
    try {
      const isWin = process.platform === 'win32';
      const cmd = isWin ? 'where.exe' : 'which';
      const out = execFileSync(cmd, ['ffmpeg'], { encoding: 'utf-8', timeout: 5000 }).trim();
      const firstLine = out.split(/\r?\n/)[0];
      if (firstLine && fs.existsSync(firstLine)) {
        return firstLine;
      }
    } catch {
      // ffmpeg not in PATH
    }

    return null;
  }
}
