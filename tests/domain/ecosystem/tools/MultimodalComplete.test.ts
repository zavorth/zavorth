import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthVisionService } from '../../../../src/domain/channels/media/ZavorthVisionService';
import { ZavorthAudioAnalyzerService } from '../../../../src/domain/channels/media/ZavorthAudioAnalyzerService';
import { ZavorthVideoAnalyzerService } from '../../../../src/domain/channels/media/ZavorthVideoAnalyzerService';
import { DocumentIntelligenceService } from '../../../../src/domain/ecosystem/DocumentIntelligenceService';
import { CodeIntelligenceService } from '../../../../src/domain/ecosystem/CodeIntelligenceService';
import { resolveConfiguredVisionTarget } from '../../../../src/domain/providers/infrastructure/vision/VisionProviderResolution.js';
import { SttBackendRegistry } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/SttBackendRegistry.js';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'multimodal-'));

describe('Multimodal Services', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  describe('ZavorthVisionService', () => {
    const svc = new ZavorthVisionService();

    it('has correct name', () => { expect(svc.name).toBe('zavorth_vision'); });
    it('has description', () => { expect(svc.description).toBeTruthy(); });
    it('has parameters', () => { expect(svc.parameters).toBeDefined(); });
    it('returns error without action', async () => { expect(await svc.execute({})).toContain('Error'); });
    it('returns error without image', async () => { expect(await svc.execute({ action: 'analyze' })).toContain('Error'); });
    it('returns error for invalid action', async () => {
      const r = await svc.execute({ action: 'invalid', image_path: '/tmp/test.jpg' });
      expect(r).toContain('invalid');
    });
    it('returns error for non-existent file', async () => {
      const r = await svc.execute({ action: 'analyze', image_path: '/nonexistent' });
      expect(r).toContain('Error');
    });
    it('getDefinition returns valid structure', () => {
      const def = svc.getDefinition();
      expect(def.name).toBe('zavorth_vision');
      expect(def.parameters).toBeDefined();
    });
  });

  describe('ZavorthAudioAnalyzerService', () => {
    const svc = new ZavorthAudioAnalyzerService();

    it('has correct name', () => { expect(svc.name).toBe('zavorth_audio_analyzer'); });
    it('has description', () => { expect(svc.description).toBeTruthy(); });
    it('has parameters', () => { expect(svc.parameters).toBeDefined(); });
    it('returns error without action', async () => { expect(await svc.execute({})).toContain('Error'); });
    it('returns error without audio', async () => { expect(await svc.execute({ action: 'analyze' })).toContain('Error'); });
    it('lists capabilities', async () => { expect(await svc.execute({ action: 'list_capabilities' })).toContain('analyze'); });
    it('returns error for invalid action', async () => {
      const r = await svc.execute({ action: 'invalid', audio_path: '/tmp/test.mp3' });
      expect(r).toContain('invalid');
    });
    it('returns error for non-existent file', async () => {
      const r = await svc.execute({ action: 'analyze', audio_path: '/nonexistent' });
      expect(r).toContain('Error');
    });
    it('getDefinition returns valid structure', () => {
      const def = svc.getDefinition();
      expect(def.name).toBe('zavorth_audio_analyzer');
      expect(def.parameters).toBeDefined();
    });
  });

  describe('ZavorthVideoAnalyzerService', () => {
    const svc = new ZavorthVideoAnalyzerService();

    it('has correct name', () => { expect(svc.name).toBe('zavorth_video_analyzer'); });
    it('has description', () => { expect(svc.description).toBeTruthy(); });
    it('has parameters', () => { expect(svc.parameters).toBeDefined(); });
    it('returns error without action', async () => { expect(await svc.execute({})).toContain('Error'); });
    it('returns error without video', async () => { expect(await svc.execute({ action: 'analyze' })).toContain('Error'); });
    it('lists capabilities', async () => { expect(await svc.execute({ action: 'list_capabilities' })).toContain('analyze'); });
    it('returns error for invalid action', async () => {
      const r = await svc.execute({ action: 'invalid', video_path: '/tmp/test.mp4' });
      expect(r).toContain('invalid');
    });
    it('returns error for non-existent file', async () => {
      const r = await svc.execute({ action: 'analyze', video_path: '/nonexistent' });
      expect(r).toContain('Error');
    });
    it('getDefinition returns valid structure', () => {
      const def = svc.getDefinition();
      expect(def.name).toBe('zavorth_video_analyzer');
      expect(def.parameters).toBeDefined();
    });
  });

  describe('Universal multimodal provider system', () => {
    it('resolves the image-operation target through the neutral provider system', () => {
      const target = resolveConfiguredVisionTarget();
      // Either a configured provider serves the operation (neutral id/model
      // pair) or the resolution degrades to null — never a throw.
      if (target !== null) {
        expect(typeof target.providerId).toBe('string');
        expect(target.providerId.length).toBeGreaterThan(0);
        expect(typeof target.modelId).toBe('string');
      } else {
        expect(target).toBeNull();
      }
    });

    it('never throws when no provider can serve the operation', () => {
      expect(() => resolveConfiguredVisionTarget()).not.toThrow();
    });

    it('audio analyzer degrades to an explicit unavailable result with no STT provider', async () => {
      const svc = new ZavorthAudioAnalyzerService({ registry: new SttBackendRegistry() });
      const file = path.join(dir, 'clip.mp3');
      fs.writeFileSync(file, 'x');

      const analysis = await svc.execute({ action: 'analyze', audio_path: file });
      expect(analysis).toContain('No audio transcription provider available');

      const transcription = await svc.execute({ action: 'transcribe', audio_path: file });
      expect(transcription).toContain('Error: No audio transcription provider available');
    });

    it('keeps the shell-out multimodal selector retired', () => {
      const retiredSelector = path.resolve(
        __dirname, '..', '..', '..', '..',
        'src', 'domain', 'providers', 'infrastructure', 'adapters', 'MultimodalProviderSelector.ts',
      );
      expect(fs.existsSync(retiredSelector)).toBe(false);
    });
  });

  describe('DocumentIntelligenceService', () => {
    const svc = new DocumentIntelligenceService({ storageDir: dir });

    it('analyzes document', async () => {
      const file = path.join(dir, 'test.txt');
      fs.writeFileSync(file, 'Hello world. This is a test document with some content.');
      const r = await svc.analyze(file);
      expect(r).toContain('Document Analysis');
    });

    it('extracts text', () => {
      const file = path.join(dir, 'test.txt');
      fs.writeFileSync(file, 'Hello world');
      expect(svc.extractText(file)).toBe('Hello world');
    });

    it('gets metadata', () => {
      const file = path.join(dir, 'test.txt');
      fs.writeFileSync(file, 'Hello world test');
      const meta = svc.getMetadata(file);
      expect(meta.filename).toBe('test.txt');
      expect(meta.words).toBe(3);
    });

    it('extracts sections', () => {
      const content = '# Title\nSome content\n## Subtitle\nMore content';
      const sections = svc.extractSections(content);
      expect(sections.length).toBe(2);
    });

    it('generates summary', () => {
      const content = 'This is sentence one. This is sentence two. This is sentence three.';
      const summary = svc.generateSummary(content, 50);
      expect(summary.length).toBeLessThanOrEqual(60);
    });

    it('compares documents', () => {
      const file1 = path.join(dir, 'a.txt');
      const file2 = path.join(dir, 'b.txt');
      fs.writeFileSync(file1, 'hello world foo');
      fs.writeFileSync(file2, 'hello world bar');
      const r = svc.compareDocuments(file1, file2);
      expect(r).toContain('Similarity');
    });

    it('searches in document', () => {
      const file = path.join(dir, 'test.txt');
      fs.writeFileSync(file, 'Line 1\nLine 2 with keyword\nLine 3');
      const r = svc.searchInDocument(file, 'keyword');
      expect(r).toContain('keyword');
    });

    it('extracts keywords', () => {
      const content = 'hello world hello test world hello';
      const r = svc.extractKeywords(content);
      expect(r).toContain('hello');
    });

    it('returns error for non-existent file', async () => { expect(await svc.analyze('/nonexistent')).toContain('Error'); });
    it('returns error for non-existent search', () => { expect(svc.searchInDocument('/nonexistent', 'test')).toContain('Error'); });
  });

  describe('CodeIntelligenceService', () => {
    const svc = new CodeIntelligenceService({ storageDir: dir });

    it('analyzes code', () => {
      const file = path.join(dir, 'test.ts');
      fs.writeFileSync(file, 'function hello() {\n  console.log("hi");\n}\n');
      const r = svc.analyzeCode(file);
      expect(r).toContain('Code Analysis');
    });

    it('gets metrics', () => {
      const file = path.join(dir, 'test.ts');
      fs.writeFileSync(file, '// comment\nconst x = 1;\n\nfunction foo() {}\n');
      const metrics = svc.getMetrics(file);
      expect(metrics.language).toBe('typescript');
      expect(metrics.functions).toBe(1);
    });

    it('extracts functions', () => {
      const content = 'function hello() {}\nconst foo = () => {}\n';
      const funcs = svc.extractFunctions(content, 'typescript');
      expect(funcs.length).toBe(2);
    });

    it('extracts classes', () => {
      const content = 'class MyClass {\n  method() {}\n}\n';
      const classes = svc.extractClasses(content, 'typescript');
      expect(classes.length).toBe(1);
    });

    it('calculates complexity', () => {
      const content = 'if (a) { if (b) { if (c) {} } }';
      const complexity = svc.calculateComplexity(content, 'typescript');
      expect(complexity).toBeGreaterThan(1);
    });

    it('detects issues', () => {
      const content = 'console.log("test");\n// TODO: fix this';
      const issues = svc.detectIssues(content, 'typescript');
      expect(issues.length).toBeGreaterThan(0);
    });

    it('searches code', () => {
      const subdir = path.join(dir, 'src');
      fs.mkdirSync(subdir);
      fs.writeFileSync(path.join(subdir, 'test.ts'), 'function hello() {}');
      const r = svc.searchCode(dir, 'hello');
      expect(r).toContain('hello');
    });

    it('suggests refactoring', () => {
      const file = path.join(dir, 'test.ts');
      fs.writeFileSync(file, 'function foo() {}\n');
      const r = svc.suggestRefactoring(file);
      expect(r).toBeDefined();
    });

    it('returns error for non-existent file', () => { expect(svc.analyzeCode('/nonexistent')).toContain('Error'); });
    it('returns error for non-existent search', () => { expect(svc.searchCode('/nonexistent', 'test')).toContain('Error'); });
  });
});
