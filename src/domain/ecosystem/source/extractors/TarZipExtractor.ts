import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type {
  ArchiveEnginePort,
  ArchiveExtractorPort,
} from '../../../../contracts/capability/source/SourceTransportContract.js';

export class SystemArchiveEngine implements ArchiveEnginePort {
  public async extractTar(archivePath: string, destinationDir: string): Promise<void> {
    execFileSync('tar', ['-xzf', archivePath, '-C', destinationDir], { stdio: 'ignore' });
  }

  public async extractZip(archivePath: string, destinationDir: string): Promise<void> {
    try {
      execFileSync('tar', ['-xf', archivePath, '-C', destinationDir], { stdio: 'ignore' });
    } catch {
      execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `Expand-Archive -Path "${archivePath}" -DestinationPath "${destinationDir}" -Force`],
        { stdio: 'ignore' }
      );
    }
  }
}

export class TarZipExtractor implements ArchiveExtractorPort {
  public readonly id = 'tar-zip-extractor';
  public readonly supportedExtensions = ['.zip', '.tar.gz', '.tgz', '.tar'] as const;

  constructor(private readonly engine: ArchiveEnginePort = new SystemArchiveEngine()) {}

  public canExtract(filePath: string): boolean {
    const lower = filePath.toLowerCase();
    return this.supportedExtensions.some((ext) => lower.endsWith(ext));
  }

  public async extract(archivePath: string, destinationDir: string): Promise<void> {
    const resolvedArchive = path.resolve(archivePath);
    const resolvedDest = path.resolve(destinationDir);

    if (!fs.existsSync(resolvedArchive)) {
      throw new Error(`Archive not found: ${resolvedArchive}`);
    }

    fs.mkdirSync(resolvedDest, { recursive: true });

    if (archivePath.endsWith('.zip')) {
      await this.engine.extractZip(resolvedArchive, resolvedDest);
    } else {
      await this.engine.extractTar(resolvedArchive, resolvedDest);
    }
  }
}
