import fs from 'fs';
import path from 'path';
import os from 'os';
import yaml from 'js-yaml';
import {
  ZavorthSkillLearningEngine,
  type TrajectoryTurn,
} from '../../../../src/domain/ecosystem/skills/ZavorthSkillLearningEngine.js';

describe('ZavorthSkillLearningEngine (R4)', () => {
  let engine: ZavorthSkillLearningEngine;
  let tempDir: string;

  beforeEach(() => {
    engine = new ZavorthSkillLearningEngine();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-skill-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Secret Scrubbing', () => {
    it('redacts OpenAI, Anthropic, and Google AI API keys from text', () => {
      const sensitiveText = [
        'OpenAI: sk-proj-1234567890abcdef1234567890',
        'Anthropic: sk-ant-api03-abcdefghijklmnopqrstuvwxyz',
        'Gemini: AIzaSyD1234567890123456789012345678901',
      ].join('\n');

      const scrubbed = engine.scrubSecrets(sensitiveText);

      expect(scrubbed).not.toContain('sk-proj-1234567890abcdef1234567890');
      expect(scrubbed).not.toContain('sk-ant-api03-abcdefghijklmnopqrstuvwxyz');
      expect(scrubbed).not.toContain('AIzaSyD1234567890123456789012345678901');
      expect(scrubbed).toContain('[REDACTED_API_KEY]');
    });

    it('redacts JWT and Bearer authentication tokens', () => {
      const text = 'Authorization: Bearer mySecretToken123456789. Token: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozS6UpcM_secret_signature_here';
      const scrubbed = engine.scrubSecrets(text);

      expect(scrubbed).not.toContain('mySecretToken123456789');
      expect(scrubbed).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(scrubbed).toContain('Bearer [REDACTED_TOKEN]');
      expect(scrubbed).toContain('[REDACTED_JWT]');
    });

    it('redacts private key blocks', () => {
      const privateKey = `
-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA0Y123456789abcdefghijklmnopqrstuvwxyz
-----END RSA PRIVATE KEY-----
`;
      const scrubbed = engine.scrubSecrets(`Connecting with key:\n${privateKey}`);
      expect(scrubbed).not.toContain('MIIEowIBAAKCAQEA0Y123456789');
      expect(scrubbed).toContain('[REDACTED_PRIVATE_KEY]');
    });

    it('redacts AWS Access Keys and passwords', () => {
      const text = 'AWS_KEY: AKIAIOSFODNN7EXAMPLE, password: "SuperSecretPassword123!"';
      const scrubbed = engine.scrubSecrets(text);

      expect(scrubbed).not.toContain('AKIAIOSFODNN7EXAMPLE');
      expect(scrubbed).not.toContain('SuperSecretPassword123!');
      expect(scrubbed).toContain('[REDACTED_AWS_KEY]');
    });

    it('recursively scrubs secrets across nested objects and arrays', () => {
      const nestedData = {
        user: 'admin',
        auth: {
          token: 'Bearer sensitiveTokenValue999',
          keys: ['sk-1234567890abcdefghijklm', 'safe-public-id'],
        },
        payload: {
          nested: {
            apiKey: 'sk-ant-secretKey1234567890',
          },
        },
      };

      const scrubbed = engine.scrubObject(nestedData);

      expect(scrubbed.auth.token).toBe('Bearer [REDACTED_TOKEN]');
      expect(scrubbed.auth.keys[0]).toBe('[REDACTED_API_KEY]');
      expect(scrubbed.auth.keys[1]).toBe('safe-public-id');
      expect(scrubbed.payload.nested.apiKey).toBe('[REDACTED_API_KEY]');
    });
  });

  describe('Skill Synthesis from Trajectory', () => {
    it('synthesizes a complete skill package from a multi-turn tool trajectory', async () => {
      const trajectory: Array<TrajectoryTurn> = [
        {
          turnIndex: 0,
          role: 'user',
          content: 'Deploy the Docker container to the production cluster with rollback configuration',
        },
        {
          turnIndex: 1,
          role: 'assistant',
          content: 'I will first check the current cluster health and inspect running services.',
          toolCalls: [
            {
              name: 'docker_ps',
              args: { filter: 'status=running', cluster: 'prod-main' },
              result: { containers: ['srv-1', 'srv-2'] },
            },
          ],
        },
        {
          turnIndex: 2,
          role: 'assistant',
          content: 'Step 1: Inspect cluster readiness.\nStep 2: Deploy new container image with health check.\nStep 3: Verify deployment status.',
          toolCalls: [
            {
              name: 'docker_deploy',
              args: { image: 'app:v2.1.0', secretKey: 'sk-1234567890abcdef1234567890', replicas: 3 },
              result: { status: 'deployed', rolloutId: 'ro-9988' },
            },
          ],
        },
        {
          turnIndex: 3,
          role: 'assistant',
          content: 'Container deployment completed successfully. Cluster is healthy.',
        },
      ];

      const pkg = await engine.synthesizeSkillFromTrajectory(trajectory, {
        domainContext: 'devops',
      });

      expect(pkg.name).toBeDefined();
      expect(pkg.category).toBe('devops');
      expect(pkg.description).toContain('Deploy the Docker container');
      expect(pkg.steps).toBeDefined();
      expect(pkg.steps!.length).toBeGreaterThanOrEqual(2);

      // Verify YAML frontmatter is valid and scrubbed
      expect(pkg.frontmatter.tools).toEqual(expect.arrayContaining(['docker_ps', 'docker_deploy']));
      expect(pkg.frontmatter.author).toBe('ZavorthSkillLearningEngine');
      expect(pkg.frontmatter.version).toBe('1.0.0');

      // Verify markdown content
      expect(pkg.skillMarkdown).toContain('---');
      expect(pkg.skillMarkdown).toContain('# ' + pkg.name);
      expect(pkg.skillMarkdown).toContain('## Required Tools');
      expect(pkg.skillMarkdown).toContain('`docker_deploy`');
      expect(pkg.skillMarkdown).toContain('## Procedural Execution Steps');

      // Verify YAML frontmatter parses correctly
      const parsedFrontmatter = yaml.load(pkg.skillMarkdown.split('---')[1]) as Record<string, unknown>;
      expect(parsedFrontmatter.name).toBe(pkg.name);
      expect(parsedFrontmatter.category).toBe('devops');

      // Verify secrets were scrubbed in reference files
      expect(pkg.referenceFiles).toBeDefined();
      expect(pkg.referenceFiles!.length).toBeGreaterThanOrEqual(1);
      const toolPatterns = pkg.referenceFiles!.find((rf) => rf.relativePath === 'references/tool_patterns.md');
      expect(toolPatterns).toBeDefined();
      expect(toolPatterns!.content).not.toContain('sk-1234567890abcdef1234567890');
    });

    it('handles custom skill names and domain contexts', async () => {
      const trajectory: Array<TrajectoryTurn> = [
        {
          turnIndex: 0,
          role: 'user',
          content: 'Extract financial metrics from invoice PDF',
        },
        {
          turnIndex: 1,
          role: 'assistant',
          content: 'Extracting data.',
          toolCalls: [
            {
              name: 'pdf_parser',
              args: { file: 'invoice.pdf' },
              result: { total: 1500 },
            },
          ],
        },
      ];

      const pkg = await engine.synthesizeSkillFromTrajectory(trajectory, {
        skillName: 'pdf-invoice-extractor',
        domainContext: 'finance',
      });

      expect(pkg.name).toBe('pdf-invoice-extractor');
      expect(pkg.category).toBe('finance');
      expect(pkg.frontmatter.name).toBe('pdf-invoice-extractor');
    });

    it('sorts out-of-order trajectory turns properly', async () => {
      const trajectory: Array<TrajectoryTurn> = [
        { turnIndex: 2, role: 'assistant', content: 'Step 3: Finished' },
        { turnIndex: 0, role: 'user', content: 'Execute pipeline' },
        { turnIndex: 1, role: 'assistant', content: 'Step 1: Starting' },
      ];

      const pkg = await engine.synthesizeSkillFromTrajectory(trajectory);
      expect(pkg.steps![0]).toContain('pipeline');
    });

    it('throws error when trajectory turns array is empty', async () => {
      await expect(engine.synthesizeSkillFromTrajectory([])).rejects.toThrow(
        'Cannot synthesize skill: Trajectory turns array is empty.'
      );
    });
  });

  describe('Skill Export to Directory', () => {
    it('exports SKILL.md, references, and steps files to the target directory', async () => {
      const trajectory: Array<TrajectoryTurn> = [
        {
          turnIndex: 0,
          role: 'user',
          content: 'Manage git branch releases and tag changes',
        },
        {
          turnIndex: 1,
          role: 'assistant',
          content: 'Creating git release tag.',
          toolCalls: [
            {
              name: 'git_tag',
              args: { tag: 'v1.0.0', message: 'Release v1.0.0' },
            },
          ],
        },
      ];

      const pkg = await engine.synthesizeSkillFromTrajectory(trajectory, {
        skillName: 'git-release-manager',
      });

      const exportPath = path.join(tempDir, 'git-release-skill');
      const resultDir = await engine.exportToSkillDirectory(pkg, exportPath);

      expect(resultDir).toBe(path.resolve(exportPath));
      expect(fs.existsSync(path.join(resultDir, 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(resultDir, 'references', 'tool_patterns.md'))).toBe(true);
      expect(fs.existsSync(path.join(resultDir, 'references', 'guidelines.md'))).toBe(true);
      expect(fs.existsSync(path.join(resultDir, 'steps', 'execution_plan.md'))).toBe(true);

      const skillMdContent = fs.readFileSync(path.join(resultDir, 'SKILL.md'), 'utf8');
      expect(skillMdContent).toContain('git-release-manager');
      expect(skillMdContent).toContain('git_tag');
    });

    it('throws error when invalid package or empty target directory is provided', async () => {
      await expect(
        engine.exportToSkillDirectory({} as unknown as SynthesizedSkillPackage, tempDir)
      ).rejects.toThrow('Invalid skill package provided for export.');

      const validPkg = await engine.synthesizeSkillFromTrajectory([
        { turnIndex: 0, role: 'user', content: 'Test skill' },
      ]);

      await expect(
        engine.exportToSkillDirectory(validPkg, '')
      ).rejects.toThrow('Target directory path must be a valid non-empty string.');
    });
  });

  describe('Tool Signatures and Extraction', () => {
    it('computes invocation counts and aggregates parameter keys', () => {
      const turns: Array<TrajectoryTurn> = [
        {
          turnIndex: 0,
          role: 'assistant',
          content: 'Calling read_file',
          toolCalls: [
            { name: 'read_file', args: { path: 'a.txt' } },
            { name: 'read_file', args: { path: 'b.txt' } },
            { name: 'write_file', args: { path: 'c.txt', content: 'data' } },
          ],
        },
      ];

      const signatures = engine.extractToolSignatures(turns);
      expect(signatures).toHaveLength(2);

      const readFileSig = signatures.find((s) => s.name === 'read_file');
      expect(readFileSig).toBeDefined();
      expect(readFileSig!.count).toBe(2);

      const writeFileSig = signatures.find((s) => s.name === 'write_file');
      expect(writeFileSig).toBeDefined();
      expect(writeFileSig!.count).toBe(1);
    });
  });
});
