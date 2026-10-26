import fs from 'fs';
import path from 'path';
import os from 'os';
import JSZip from 'jszip';
import {
  ZavorthPackGenerator,
  type ZPackManifest,
} from '../../../../../src/domain/ecosystem/skills/packs/ZavorthPackGenerator.js';

describe('ZavorthPackGenerator (R8)', () => {
  let generator: ZavorthPackGenerator;
  let tempDir: string;

  beforeEach(() => {
    generator = new ZavorthPackGenerator();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pack-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  const sampleManifest: Omit<ZPackManifest, 'createdAt'> = {
    id: 'data-engineering-pack',
    name: 'Data Engineering Pack',
    version: '1.2.0',
    description: 'Domain bundle for data pipeline orchestration and SQL transformations.',
    domain: 'data-engineering',
    author: 'Zavorth Core Team',
    skills: [
      {
        id: 'sql-optimizer',
        name: 'SQL Query Optimizer',
        path: 'skills/sql-optimizer',
      },
      {
        id: 'schema-migrator',
        name: 'Database Schema Migrator',
        path: 'skills/schema-migrator',
      },
    ],
    tools: [
      {
        name: 'run_sql_query',
        description: 'Executes a validated read-only SQL query against database backend.',
        schema: {
          type: 'object',
          properties: {
            query: { type: 'string' },
          },
          required: ['query'],
        },
      },
    ],
    workflows: [
      {
        id: 'etl-pipeline-review',
        name: 'ETL Pipeline Review Workflow',
        steps: ['Inspect database schemas', 'Analyze indexing strategies', 'Generate optimization report'],
      },
    ],
    promptTemplates: [
      {
        id: 'sql-explain-prompt',
        name: 'SQL Explain Analysis Prompt',
        template: 'Explain query plan for: {{query}}',
      },
    ],
    dependencies: {
      'better-sqlite3': '^12.8.0',
    },
  };

  const sampleSkillSources = [
    {
      relativePath: 'skills/sql-optimizer/SKILL.md',
      content: '# SQL Optimizer Skill\n\nOptimizes complex queries.',
    },
    {
      relativePath: 'skills/sql-optimizer/references/patterns.md',
      content: 'Index patterns for B-Trees and Hash indexes.',
    },
    {
      relativePath: 'skills/schema-migrator/SKILL.md',
      content: '# Schema Migrator Skill\n\nApplies versioned migrations.',
    },
  ];

  describe('Pack Generation', () => {
    it('generates a valid portable .zpack archive buffer with manifest and skill assets', async () => {
      const generated = await generator.generatePack({
        manifest: sampleManifest,
        skillSources: sampleSkillSources,
        extraFiles: [
          {
            relativePath: 'README.md',
            content: '# Data Engineering Pack Readme',
          },
        ],
      });

      expect(generated.manifest.id).toBe('data-engineering-pack');
      expect(generated.manifest.createdAt).toBeDefined();
      expect(generated.fileCount).toBe(5); // zpack.json + 3 skill files + 1 extra file
      expect(Buffer.isBuffer(generated.archiveBuffer)).toBe(true);
      expect(generated.archiveBuffer.length).toBeGreaterThan(100);

      // Verify zip contents directly with JSZip
      const zip = await JSZip.loadAsync(generated.archiveBuffer);
      expect(zip.file('zpack.json')).not.toBeNull();
      expect(zip.file('skills/sql-optimizer/SKILL.md')).not.toBeNull();
      expect(zip.file('skills/schema-migrator/SKILL.md')).not.toBeNull();
      expect(zip.file('README.md')).not.toBeNull();

      const manifestContent = await zip.file('zpack.json')!.async('string');
      const parsedManifest = JSON.parse(manifestContent);
      expect(parsedManifest.id).toBe('data-engineering-pack');
      expect(parsedManifest.skills).toHaveLength(2);
      expect(parsedManifest.tools).toHaveLength(1);
    });

    it('rejects manifest with empty skills or invalid ID', async () => {
      const invalidManifest = {
        ...sampleManifest,
        id: 'invalid id with spaces!',
        skills: [],
      };

      await expect(
        generator.generatePack({
          manifest: invalidManifest,
          skillSources: sampleSkillSources,
        })
      ).rejects.toThrow('Z-Pack manifest validation failed');
    });

    it('rejects pack generation when skill sources array is empty', async () => {
      await expect(
        generator.generatePack({
          manifest: sampleManifest,
          skillSources: [],
        })
      ).rejects.toThrow('At least one skill source file must be provided');
    });
  });

  describe('Pack Validation', () => {
    it('validates a compliant .zpack buffer and extracts manifest', async () => {
      const generated = await generator.generatePack({
        manifest: sampleManifest,
        skillSources: sampleSkillSources,
      });

      const validation = await generator.validatePack(generated.archiveBuffer);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.manifest).toBeDefined();
      expect(validation.manifest!.id).toBe('data-engineering-pack');
    });

    it('validates a .zpack file from a disk path', async () => {
      const generated = await generator.generatePack({
        manifest: sampleManifest,
        skillSources: sampleSkillSources,
      });

      const packPath = path.join(tempDir, 'test-pack.zpack');
      await generator.exportPackToFile(generated, packPath);

      const validation = await generator.validatePack(packPath);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.manifest!.name).toBe('Data Engineering Pack');
    });

    it('flags non-existent files when validating via path string', async () => {
      const validation = await generator.validatePack(path.join(tempDir, 'non-existent.zpack'));
      expect(validation.valid).toBe(false);
      expect(validation.errors[0]).toContain('Archive file not found');
    });

    it('detects corrupted or non-zip buffer data', async () => {
      const corruptedBuffer = Buffer.from('this is not a zip file header');
      const validation = await generator.validatePack(corruptedBuffer);

      expect(validation.valid).toBe(false);
      expect(validation.errors[0]).toContain('Corrupted or invalid zip archive');
    });

    it('detects missing zpack.json manifest', async () => {
      const zip = new JSZip();
      zip.file('random.txt', 'some random content');
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });

      const validation = await generator.validatePack(buffer);
      expect(validation.valid).toBe(false);
      expect(validation.errors[0]).toContain('missing required zpack.json');
    });

    it('detects schema errors in zpack.json', async () => {
      const zip = new JSZip();
      zip.file('zpack.json', JSON.stringify({ id: 123, domain: 'test' })); // id should be string, missing required fields
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });

      const validation = await generator.validatePack(buffer);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('Manifest schema violation'))).toBe(true);
    });

    it('detects missing declared skill files in the archive', async () => {
      const zip = new JSZip();
      const manifest: ZPackManifest = {
        id: 'broken-pack',
        name: 'Broken Pack',
        version: '1.0.0',
        description: 'Pack with missing skill files',
        domain: 'testing',
        skills: [{ id: 'missing-skill', name: 'Missing Skill', path: 'skills/missing-skill' }],
        createdAt: new Date().toISOString(),
      };
      zip.file('zpack.json', JSON.stringify(manifest));
      // Notice: not adding the skill files to the zip!
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });

      const validation = await generator.validatePack(buffer);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('no matching files exist in archive'))).toBe(true);
    });

    it('detects insecure path traversal entries in archive', async () => {
      const zip = new JSZip();
      const manifest: ZPackManifest = {
        id: 'insecure-pack',
        name: 'Insecure Pack',
        version: '1.0.0',
        description: 'Pack with path traversal attempt',
        domain: 'security',
        skills: [{ id: 's1', name: 'S1', path: 'skills/s1' }],
        createdAt: new Date().toISOString(),
      };
      zip.file('zpack.json', JSON.stringify(manifest));
      zip.file('../evil.txt', 'malicious content');
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });

      const validation = await generator.validatePack(buffer);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('path traversal'))).toBe(true);
    });
  });

  describe('Pack Unpacking', () => {
    it('unpacks all archive files to the destination directory', async () => {
      const generated = await generator.generatePack({
        manifest: sampleManifest,
        skillSources: sampleSkillSources,
        extraFiles: [
          { relativePath: 'workflows/etl.json', content: '{"name": "etl"}' },
        ],
      });

      const unpackTarget = path.join(tempDir, 'unpacked');
      const result = await generator.unpackToDirectory(generated.archiveBuffer, unpackTarget);

      expect(result.manifest.id).toBe('data-engineering-pack');
      expect(result.extractedFiles).toContain('zpack.json');
      expect(result.extractedFiles).toContain('skills/sql-optimizer/SKILL.md');
      expect(result.extractedFiles).toContain('skills/schema-migrator/SKILL.md');
      expect(result.extractedFiles).toContain('workflows/etl.json');

      expect(fs.existsSync(path.join(unpackTarget, 'zpack.json'))).toBe(true);
      expect(fs.existsSync(path.join(unpackTarget, 'skills', 'sql-optimizer', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(unpackTarget, 'workflows', 'etl.json'))).toBe(true);

      const skillContent = fs.readFileSync(path.join(unpackTarget, 'skills', 'sql-optimizer', 'SKILL.md'), 'utf8');
      expect(skillContent).toContain('SQL Optimizer Skill');
    });

    it('throws error when attempting to unpack invalid or corrupted archive', async () => {
      const corrupted = Buffer.from('invalid zip');
      const unpackTarget = path.join(tempDir, 'unpacked-fail');

      await expect(
        generator.unpackToDirectory(corrupted, unpackTarget)
      ).rejects.toThrow('Cannot unpack invalid Z-Pack archive');
    });

    it('throws error when destination directory is empty', async () => {
      const generated = await generator.generatePack({
        manifest: sampleManifest,
        skillSources: sampleSkillSources,
      });

      await expect(
        generator.unpackToDirectory(generated.archiveBuffer, '')
      ).rejects.toThrow('Destination directory path must be a valid non-empty string.');
    });
  });
});
