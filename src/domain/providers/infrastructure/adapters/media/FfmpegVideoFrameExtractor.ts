import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { logger } from '../../../../../logger.js';
import type {
  ExtractedVideoFrame,
  IVideoFrameExtractor,
} from '../../../domain/ports/IVisionDistillerEngine.js';

const execFileAsync = promisify(execFile);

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
      } catch (error) { logger.debug('Ignored if created concurrently', error); }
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
      const ptsTimestamps: number[] = [];

      // 1. First attempt: Intelligent Scene Change Detection with real pts_time extraction via showinfo
      if (detectSceneChanges) {
        try {
          const { stderr } = await execFileAsync(
            this.ffmpegPath,
            [
              '-y',
              '-i', videoPath,
              '-vf', "select='gt(scene,0.4)',showinfo,scale=720:-1",
              '-vsync', 'vfr',
              '-frames:v', String(maxFrames),
              path.join(sessionDir, 'scene_%03d.png'),
            ],
            { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 },
          );

          frameFiles = fs.readdirSync(sessionDir)
            .filter((f) => f.startsWith('scene_') && f.endsWith('.png'))
            .sort();

          // Parse exact pts_time from showinfo logs (e.g. pts_time:14.234)
          const ptsMatches = [...stderr.matchAll(/pts_time:([0-9.]+)/g)];
          for (const match of ptsMatches) {
            const parsed = parseFloat(match[1]);
            if (Number.isFinite(parsed)) {
              ptsTimestamps.push(parsed);
            }
          }
        } catch (sceneErr: unknown) {
          logger.warn('[FfmpegExtractor] Scene detection pass failed, will try interval fallback', sceneErr);
        }
      }

      // 2. Fallback: Uniform Interval Sampling if scene cuts didn't yield frames
      if (frameFiles.length === 0) {
        try {
          await execFileAsync(
            this.ffmpegPath,
            [
              '-y',
              '-i', videoPath,
              '-vf', `fps=1/${interval},scale=720:-1`,
              '-frames:v', String(maxFrames),
              path.join(sessionDir, 'frame_%03d.png'),
            ],
            { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 },
          );

          frameFiles = fs.readdirSync(sessionDir)
            .filter((f) => f.startsWith('frame_') && f.endsWith('.png'))
            .sort();
        } catch (intervalErr: unknown) {
          logger.warn('[FfmpegExtractor] Interval sampling failed', intervalErr);
        }
      }

      // 3. Disk safety: If extraction yielded zero frames, clean up sessionDir immediately
      if (frameFiles.length === 0) {
        try {
          fs.rmSync(sessionDir, { recursive: true, force: true });
        } catch (error) { logger.debug('Suppressed', error); }
        return [];
      }

      return frameFiles.map((filename, index) => {
        const fullPath = path.join(sessionDir, filename);
        // Use real pts_time if available from scene detection, otherwise uniform index * interval
        const actualTimestamp = ptsTimestamps[index] !== undefined
          ? ptsTimestamps[index]
          : index * interval;

        return {
          timestampSeconds: actualTimestamp,
          frameFilePath: fullPath,
        };
      });
    } catch (err: unknown) {
      logger.warn('[FfmpegExtractor] Frame extraction aborted', err);
      // Clean up orphaned session directory on abort/failure
      try {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      } catch (error) { logger.debug('Suppressed', error); }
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

    const sessionDir = path.join(this.tmpBaseDir, `probe_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    fs.mkdirSync(sessionDir, { recursive: true });
    const targetFile = path.join(sessionDir, `target_${Math.round(timestampSeconds)}s.png`);

    const targetSec = Math.max(0, timestampSeconds);
    const coarseOffset = Math.max(0, targetSec - 3);
    const fineOffset = Number((targetSec - coarseOffset).toFixed(3));

    try {
      await execFileAsync(
        this.ffmpegPath,
        [
          '-y',
          '-ss', String(coarseOffset),
          '-i', videoPath,
          '-ss', String(fineOffset),
          '-vframes', '1',
          '-vf', 'scale=1080:-1',
          targetFile,
        ],
        { timeout: 30_000, maxBuffer: 5 * 1024 * 1024 },
      );

      if (fs.existsSync(targetFile)) {
        return {
          timestampSeconds,
          frameFilePath: targetFile,
        };
      }

      try {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      } catch (error) { logger.debug('Suppressed', error); }
      return null;
    } catch (err: unknown) {
      logger.warn(`[FfmpegExtractor] Target frame extraction at ${timestampSeconds}s failed`, err);
      try {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      } catch (error) { logger.debug('Suppressed', error); }
      return null;
    }
  }

  private resolveFfmpeg(): string | null {
    // 1. Try ffmpeg-static if installed
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const globalScope = globalThis as { __non_webpack_require__?: (id: string) => unknown; require?: (id: string) => unknown };
      const req = typeof globalScope.__non_webpack_require__ === 'function' ? globalScope.__non_webpack_require__ : (typeof globalScope.require === 'function' ? globalScope.require : null);
      const mod = 'ffmpeg-static';
      const loaded = req ? req(mod) : null;
      if (typeof loaded === 'string' && loaded && fs.existsSync(loaded)) {
        return loaded;
      }
    } catch (error) { logger.debug('ffmpeg-static not present', error); }

    // 2. Try global PATH ffmpeg
    try {
      const isWin = process.platform === 'win32';
      const cmd = isWin ? 'where.exe' : 'which';
      const out = execFileSync(cmd, ['ffmpeg'], {
        encoding: 'utf-8',
        timeout: 5000,
        stdio: ['pipe', 'pipe', 'ignore'],
      }).trim();
      const firstLine = out.split(/\r?\n/)[0];
      if (firstLine && fs.existsSync(firstLine)) {
        return firstLine;
      }
    } catch (error) { logger.debug('ffmpeg not in PATH', error); }

    return null;
  }
}
