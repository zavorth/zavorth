import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { z } from 'zod';

export interface ZPackManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  domain: string;
  author?: string;
  skills: Array<{ id: string; name: string; path: string }>;
  tools?: Array<{ name: string; description: string; schema: Record<string, unknown> }>;
  workflows?: Array<{ id: string; name: string; steps: string[] }>;
  promptTemplates?: Array<{ id: string; name: string; template: string }>;
  dependencies?: Record<string, string>;
  createdAt: string;
}

export interface GeneratedZPack {
  manifest: ZPackManifest;
  archiveBuffer: Buffer;
  archivePath?: string;
  fileCount: number;
}

export interface IPackGenerator {
  generatePack(spec: {
    manifest: Omit<ZPackManifest, 'createdAt'>;
    skillSources: Array<{ relativePath: string; content: string | Buffer }>;
    extraFiles?: Array<{ relativePath: string; content: string | Buffer }>;
  }): Promise<GeneratedZPack>;
  unpackToDirectory(archiveBufferOrPath: Buffer | string, destinationDir: string): Promise<{ manifest: ZPackManifest; extractedFiles: string[] }>;
  validatePack(archiveBufferOrPath: Buffer | string): Promise<{ valid: boolean; errors: string[]; manifest?: ZPackManifest }>;
}

export const ZPackSkillReferenceSchema = z.object({
  id: z.string().min(1, 'Skill id must not be empty'),
  name: z.string().min(1, 'Skill name must not be empty'),
  path: z.string().min(1, 'Skill path must not be empty'),
});

export const ZPackToolDefinitionSchema = z.object({
  name: z.string().min(1, 'Tool name must not be empty'),
  description: z.string().default(''),
  schema: z.record(z.string(), z.unknown()).default({}),
});

export const ZPackWorkflowSchema = z.object({
  id: z.string().min(1, 'Workflow id must not be empty'),
  name: z.string().min(1, 'Workflow name must not be empty'),
  steps: z.array(z.string()).min(1, 'Workflow must contain at least one procedural step'),
});

export const ZPackPromptTemplateSchema = z.object({
  id: z.string().min(1, 'Prompt template id must not be empty'),
  name: z.string().min(1, 'Prompt template name must not be empty'),
  template: z.string().min(1, 'Prompt template content must not be empty'),
});

export const ZPackManifestSchema = z.object({
  id: z.string().min(1, 'Pack id must not be empty').regex(/^[a-z0-9_-]+$/i, 'Pack id must be alphanumeric with hyphens or underscores'),
  name: z.string().min(1, 'Pack name must not be empty'),
  version: z.string().min(1, 'Pack version must not be empty'),
  description: z.string().default(''),
  domain: z.string().min(1, 'Pack domain must not be empty'),
  author: z.string().optional(),
  skills: z.array(ZPackSkillReferenceSchema).min(1, 'Pack must contain at least one skill reference'),
  tools: z.array(ZPackToolDefinitionSchema).optional().default([]),
  workflows: z.array(ZPackWorkflowSchema).optional().default([]),
  promptTemplates: z.array(ZPackPromptTemplateSchema).optional().default([]),
  dependencies: z.record(z.string(), z.string()).optional().default({}),
  createdAt: z.string().min(1, 'createdAt timestamp must not be empty'),
});

/**
 * Agnostic Z-Pack Domain Marketplace & Pack Generator (R8).
 * Generates portable, self-contained .zpack capability bundles containing
 * multi-skill assets, tools, workflows, and prompts with strict schema validation.
 */
export class ZavorthPackGenerator implements IPackGenerator {
  /**
   * Generates a portable .zpack zip archive from manifest spec and skill source files.
   */
  public async generatePack(spec: {
    manifest: Omit<ZPackManifest, 'createdAt'>;
    skillSources: Array<{ relativePath: string; content: string | Buffer }>;
    extraFiles?: Array<{ relativePath: string; content: string | Buffer }>;
  }): Promise<GeneratedZPack> {
    if (!spec || !spec.manifest) {
      throw new Error('Invalid pack specification: Manifest definition is required.');
    }

    if (!Array.isArray(spec.skillSources) || spec.skillSources.length === 0) {
      throw new Error('Invalid pack specification: At least one skill source file must be provided.');
    }

    const completeManifest: ZPackManifest = {
      ...spec.manifest,
      createdAt: new Date().toISOString(),
      tools: spec.manifest.tools || [],
      workflows: spec.manifest.workflows || [],
      promptTemplates: spec.manifest.promptTemplates || [],
      dependencies: spec.manifest.dependencies || {},
    };

    const parseResult = ZPackManifestSchema.safeParse(completeManifest);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
      throw new Error(`Z-Pack manifest validation failed: ${errorDetails}`);
    }

    const validatedManifest = parseResult.data as ZPackManifest;
    const zip = new JSZip();

    // Add manifest to root of archive
    const manifestJson = JSON.stringify(validatedManifest, null, 2);
    zip.file('zpack.json', manifestJson);

    let totalFiles = 1;

    // Add skill sources
    for (const skillFile of spec.skillSources) {
      const normalizedPath = this.sanitizeRelativePath(skillFile.relativePath);
      zip.file(normalizedPath, skillFile.content);
      totalFiles += 1;
    }

    // Add extra files (workflows, prompts, custom tools, READMEs, etc.)
    if (spec.extraFiles && Array.isArray(spec.extraFiles)) {
      for (const extra of spec.extraFiles) {
        const normalizedPath = this.sanitizeRelativePath(extra.relativePath);
        zip.file(normalizedPath, extra.content);
        totalFiles += 1;
      }
    }

    const archiveBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: {
        level: 6,
      },
    });

    return {
      manifest: validatedManifest,
      archiveBuffer,
      fileCount: totalFiles,
    };
  }

  /**
   * Validates archive integrity, schema compliance, and skill existence.
   */
  public async validatePack(
    archiveBufferOrPath: Buffer | string
  ): Promise<{ valid: boolean; errors: string[]; manifest?: ZPackManifest }> {
    const errors: string[] = [];
    let buffer: Buffer;

    if (typeof archiveBufferOrPath === 'string') {
      if (!fs.existsSync(archiveBufferOrPath)) {
        return {
          valid: false,
          errors: [`Archive file not found at path: ${archiveBufferOrPath}`],
        };
      }
      try {
        buffer = fs.readFileSync(archiveBufferOrPath);
      } catch (err) {
        return {
          valid: false,
          errors: [`Failed to read archive file: ${err instanceof Error ? err.message : String(err)}`],
        };
      }
    } else if (Buffer.isBuffer(archiveBufferOrPath)) {
      buffer = archiveBufferOrPath;
    } else {
      return {
        valid: false,
        errors: ['Archive input must be a Buffer or a valid file path string.'],
      };
    }

    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch (err) {
      return {
        valid: false,
        errors: [`Corrupted or invalid zip archive: ${err instanceof Error ? err.message : String(err)}`],
      };
    }

    // Check for path traversal vulnerabilities in archive entries
    for (const relativePath of Object.keys(zip.files)) {
      if (this.isPathTraversal(relativePath)) {
        errors.push(`Archive contains insecure path traversal entry: ${relativePath}`);
      }
    }

    // Search for manifest file
    const manifestEntry = zip.file('zpack.json') || zip.file('manifest.json');
    if (!manifestEntry) {
      errors.push('Archive is missing required zpack.json or manifest.json in root directory.');
      return {
        valid: false,
        errors,
      };
    }

    let rawJson: string;
    try {
      rawJson = await manifestEntry.async('string');
    } catch (err) {
      errors.push(`Failed to read manifest content from archive: ${err instanceof Error ? err.message : String(err)}`);
      return {
        valid: false,
        errors,
      };
    }

    let parsedManifest: unknown;
    try {
      parsedManifest = JSON.parse(rawJson);
    } catch (err) {
      errors.push(`Invalid JSON syntax in manifest: ${err instanceof Error ? err.message : String(err)}`);
      return {
        valid: false,
        errors,
      };
    }

    const parseResult = ZPackManifestSchema.safeParse(parsedManifest);
    if (!parseResult.success) {
      for (const zodErr of parseResult.error.issues) {
        errors.push(`Manifest schema violation at '${zodErr.path.join('.')}': ${zodErr.message}`);
      }
      return {
        valid: false,
        errors,
      };
    }

    const manifest = parseResult.data as ZPackManifest;

    // Verify declared skill sources exist in the archive
    for (const skill of manifest.skills) {
      const normalizedPath = this.sanitizeRelativePath(skill.path);
      const directMatch = zip.file(normalizedPath);
      const skillMdMatch = zip.file(path.posix.join(normalizedPath, 'SKILL.md'));
      const hasPrefixFiles = Object.keys(zip.files).some((f) => f.startsWith(`${normalizedPath}/`) && !zip.files[f].dir);

      if (!directMatch && !skillMdMatch && !hasPrefixFiles) {
        errors.push(`Skill '${skill.id}' references path '${skill.path}', but no matching files exist in archive.`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      manifest: errors.length === 0 ? manifest : undefined,
    };
  }

  /**
   * Unpacks a valid .zpack archive into a destination directory with zip slip protection.
   */
  public async unpackToDirectory(
    archiveBufferOrPath: Buffer | string,
    destinationDir: string
  ): Promise<{ manifest: ZPackManifest; extractedFiles: string[] }> {
    if (!destinationDir || typeof destinationDir !== 'string') {
      throw new Error('Destination directory path must be a valid non-empty string.');
    }

    const validation = await this.validatePack(archiveBufferOrPath);
    if (!validation.valid || !validation.manifest) {
      throw new Error(`Cannot unpack invalid Z-Pack archive: ${validation.errors.join(' | ')}`);
    }

    const resolvedDest = path.resolve(destinationDir);
    fs.mkdirSync(resolvedDest, { recursive: true });

    let buffer: Buffer;
    if (typeof archiveBufferOrPath === 'string') {
      buffer = fs.readFileSync(archiveBufferOrPath);
    } else {
      buffer = archiveBufferOrPath;
    }

    const zip = await JSZip.loadAsync(buffer);
    const extractedFiles: string[] = [];

    for (const [entryPath, entry] of Object.entries(zip.files)) {
      if (entry.dir) {
        continue;
      }

      const normalizedRelative = this.sanitizeRelativePath(entryPath);
      const targetFilePath = path.resolve(resolvedDest, normalizedRelative);

      // Zip Slip safety barrier: ensure target path is within destination directory
      if (!targetFilePath.startsWith(resolvedDest + path.sep) && targetFilePath !== resolvedDest) {
        throw new Error(`Security Exception: Unpack path traversal attempt detected for file: ${entryPath}`);
      }

      const targetDir = path.dirname(targetFilePath);
      fs.mkdirSync(targetDir, { recursive: true });

      const fileContent = await entry.async('nodebuffer');
      fs.writeFileSync(targetFilePath, fileContent);
      extractedFiles.push(normalizedRelative);
    }

    return {
      manifest: validation.manifest,
      extractedFiles,
    };
  }

  /**
   * Writes a generated ZPack bundle buffer to a target .zpack file on disk.
   */
  public async exportPackToFile(pack: GeneratedZPack, targetFilePath: string): Promise<string> {
    const resolvedPath = path.resolve(targetFilePath);
    const parentDir = path.dirname(resolvedPath);
    fs.mkdirSync(parentDir, { recursive: true });
    fs.writeFileSync(resolvedPath, pack.archiveBuffer);
    return resolvedPath;
  }

  /**
   * Normalizes relative paths to POSIX style without leading/trailing slashes.
   */
  private sanitizeRelativePath(filePath: string): string {
    return filePath
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\/+$/, '')
      .trim();
  }

  /**
   * Detects path traversal indicators.
   */
  private isPathTraversal(filePath: string): boolean {
    const normalized = filePath.replace(/\\/g, '/');
    return (
      normalized.startsWith('/') ||
      normalized.startsWith('../') ||
      normalized.includes('/../') ||
      /^[a-zA-Z]:/.test(normalized)
    );
  }
}
