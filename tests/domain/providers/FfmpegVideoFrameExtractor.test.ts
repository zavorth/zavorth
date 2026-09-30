import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { execFile } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { FfmpegVideoFrameExtractor } from '../../../src/domain/providers/infrastructure/adapters/media/FfmpegVideoFrameExtractor.js';

type ExecFileCallback = (
  error: Error | null,
  result?: { stdout: string; stderr: string },
) => void;

jest.mock('node:child_process', () => ({
  ...jest.requireActual('node:child_process'),
  execFile: jest.fn(),
}));

describe('FfmpegVideoFrameExtractor', () => {
  const mockExecFile = execFile as unknown as jest.MockedFunction<typeof execFile>;
  let tempBaseDir: string;
  let testVideoPath: string;

  beforeEach(() => {
    jest.clearAllMocks();
    tempBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-extractor-test-'));
    testVideoPath = path.join(tempBaseDir, 'sample_video.mp4');
    fs.writeFileSync(testVideoPath, 'fake-video-bytes');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempBaseDir, { recursive: true, force: true });
    } catch {
      // Suppressed
    }
  });

  it('correctly reports availability when ffmpeg is configured', () => {
    const extractor = new FfmpegVideoFrameExtractor({
      ffmpegPath: 'ffmpeg',
      tmpBaseDir: tempBaseDir,
    });
    expect(extractor.isAvailable()).toBe(true);

    const missingExtractor = new FfmpegVideoFrameExtractor({
      ffmpegPath: null,
      tmpBaseDir: tempBaseDir,
    });
    expect(missingExtractor.isAvailable()).toBe(false);
  });

  it('extracts frames using scene detection and parses real pts_time from showinfo logs', async () => {
    const extractor = new FfmpegVideoFrameExtractor({
      ffmpegPath: 'ffmpeg',
      tmpBaseDir: tempBaseDir,
    });

    mockExecFile.mockImplementation(((
      _file: string,
      args: readonly string[],
      _options: unknown,
      callback?: ExecFileCallback,
    ) => {
      // Check if this was the scene detection call
      const outDirArg = args[args.length - 1];
      const targetDir = path.dirname(outDirArg);

      // Create fake frame outputs in the session directory
      fs.writeFileSync(path.join(targetDir, 'scene_001.png'), 'frame-1');
      fs.writeFileSync(path.join(targetDir, 'scene_002.png'), 'frame-2');

      const mockStderr = [
        '[Parsed_showinfo_1 @ 0x123] n:0 pts:120000 pts_time:4.250 pos:1024 fmt:rgb24',
        '[Parsed_showinfo_1 @ 0x123] n:1 pts:480000 pts_time:18.900 pos:2048 fmt:rgb24',
      ].join('\n');

      if (callback) {
        callback(null, { stdout: '', stderr: mockStderr });
      }
      return {} as unknown as ChildProcess;
    }) as typeof execFile);

    const frames = await extractor.extractFrames(testVideoPath, {
      maxFrames: 5,
      detectSceneChanges: true,
    });

    expect(frames).toHaveLength(2);
    // Real timestamps parsed from showinfo pts_time, not uniform index * interval
    expect(frames[0].timestampSeconds).toBe(4.25);
    expect(frames[1].timestampSeconds).toBe(18.9);
    expect(frames[0].frameFilePath).toMatch(/scene_001\.png$/);
    expect(frames[1].frameFilePath).toMatch(/scene_002\.png$/);
  });

  it('cleans up session directory immediately on error preventing disk leaks', async () => {
    const extractor = new FfmpegVideoFrameExtractor({
      ffmpegPath: 'ffmpeg',
      tmpBaseDir: tempBaseDir,
    });

    mockExecFile.mockImplementation(((
      _file: string,
      _args: readonly string[],
      _options: unknown,
      callback?: ExecFileCallback,
    ) => {
      if (callback) {
        callback(new Error('FFmpeg failed with exit code 1'), { stdout: '', stderr: 'Fatal error' });
      }
      return {} as unknown as ChildProcess;
    }) as typeof execFile);

    const frames = await extractor.extractFrames(testVideoPath, {
      maxFrames: 5,
      detectSceneChanges: true,
    });

    expect(frames).toEqual([]);
    // Ensure no leftover run_* directories exist inside tempBaseDir
    const remainingDirs = fs.readdirSync(tempBaseDir).filter((f) => f.startsWith('run_'));
    expect(remainingDirs).toHaveLength(0);
  });

  it('extracts targeted keyframe at specific timestamp and cleans up on missing output', async () => {
    const extractor = new FfmpegVideoFrameExtractor({
      ffmpegPath: 'ffmpeg',
      tmpBaseDir: tempBaseDir,
    });

    // 1. Successful keyframe extraction
    mockExecFile.mockImplementation(((
      _file: string,
      args: readonly string[],
      _options: unknown,
      callback?: ExecFileCallback,
    ) => {
      const targetFile = args[args.length - 1];
      fs.writeFileSync(targetFile, 'target-frame-png-bytes');
      if (callback) {
        callback(null, { stdout: '', stderr: '' });
      }
      return {} as unknown as ChildProcess;
    }) as typeof execFile);

    const result = await extractor.extractFrameAtTimestamp(testVideoPath, 42.5);
    expect(result).not.toBeNull();
    expect(result?.timestampSeconds).toBe(42.5);
    expect(result?.frameFilePath).toMatch(/target_43s\.png$/);
    // Verifies two-stage seeking: coarse seek before -i (39.5s) and fine seek after -i (3s)
    const passedArgs = mockExecFile.mock.calls[0][1] as readonly string[];
    expect(passedArgs).toContain('-ss');
    expect(passedArgs).toContain('39.5');
    expect(passedArgs).toContain('3');

    // 2. Failed extraction: file not produced
    mockExecFile.mockImplementation(((
      _file: string,
      _args: readonly string[],
      _options: unknown,
      callback?: ExecFileCallback,
    ) => {
      // Does not create the file
      if (callback) {
        callback(null, { stdout: '', stderr: '' });
      }
      return {} as unknown as ChildProcess;
    }) as typeof execFile);

    const failedResult = await extractor.extractFrameAtTimestamp(testVideoPath, 99);
    expect(failedResult).toBeNull();

    // Verify probe directories are cleaned up
    const remainingProbes = fs.readdirSync(tempBaseDir).filter((f) => f.startsWith('probe_'));
    // Only the successful run remains until consumed; the failed run is cleaned up
    expect(remainingProbes).toHaveLength(1);
  });
});
