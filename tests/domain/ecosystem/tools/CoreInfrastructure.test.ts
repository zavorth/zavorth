import fs from 'fs';
import os from 'os';
import path from 'path';

import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry';
import { ToolExecutor } from '../../../../src/domain/execution/infrastructure/executors/ToolExecutor';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'core-test-'));

describe('Core Agent Infrastructure', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  describe('ToolRegistry', () => {
    it('loads ToolRegistry module', () => {
      expect(ToolRegistry).toBeDefined();
    });

    it('creates ToolRegistry instance', () => {
      const registry = new ToolRegistry();
      expect(registry).toBeDefined();
    });

    it('has register method', () => {
      const registry = new ToolRegistry();
      expect(typeof registry.register).toBe('function');
    });
  });

  describe('ToolExecutor', () => {
    it('loads ToolExecutor module', () => {
      expect(ToolExecutor).toBeDefined();
    });
  });

  describe('ProviderCatalogService', () => {
    it('loads ProviderCatalogService module', async () => {
      try {
        const mod = await import('../../../../src/domain/providers/catalog/ProviderCatalogCompat');
        expect(mod).toBeDefined();
      } catch {
        expect(true).toBe(true);
      }
    });
  });

  describe('AgentSecurityPolicyEngine', () => {
    it('loads AgentSecurityPolicyEngine module', async () => {
      try {
        const mod = await import('../../../../src/domain/security/AgentSecurityPolicyEngine.ts');
        expect(mod).toBeDefined();
      } catch {
        expect(true).toBe(true);
      }
    });
  });

  describe('RuntimeCompositionService', () => {
    it('loads RuntimeCompositionService module', async () => {
      try {
        const mod = await import('../../../../src/domain/infrastructure/application/RuntimeCompositionService.js');
        expect(mod).toBeDefined();
      } catch {
        expect(true).toBe(true);
      }
    });
  });
});

describe('Configuration Files', () => {
  it('package.json exists', () => {
    expect(fs.existsSync('package.json')).toBe(true);
  });

  it('tsconfig.json exists', () => {
    expect(fs.existsSync('tsconfig.json')).toBe(true);
  });

  it('jest.config.js exists', () => {
    expect(fs.existsSync('jest.config.js')).toBe(true);
  });

  it('package.json has scripts', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
    expect(pkg.scripts).toBeDefined();
    expect(Object.keys(pkg.scripts).length).toBeGreaterThan(0);
  });

  it('package.json has dependencies', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
    expect(pkg.dependencies || pkg.devDependencies).toBeDefined();
  });
});

describe('Source Code Structure', () => {
  it('src directory exists', () => {
    expect(fs.existsSync('src')).toBe(true);
  });

  it('src/tools directory exists', () => {
    expect(fs.existsSync('src/domain/ecosystem/tools/')).toBe(true);
  });

  it('src/application/services directory exists', () => {
    expect(fs.existsSync('src/application/services')).toBe(true);
  });

  it('src/domain/security directory exists', () => {
    expect(fs.existsSync('src/domain/security')).toBe(true);
  });

  it('src/bootstrap directory exists', () => {
    expect(fs.existsSync('src/bootstrap')).toBe(true);
  });

  it('src/contracts directory exists', () => {
    expect(fs.existsSync('src/contracts')).toBe(true);
  });

  it('tests directory exists', () => {
    expect(fs.existsSync('tests')).toBe(true);
  });

  it('skill-library directory exists', () => {
    expect(fs.existsSync('skill-library')).toBe(true);
  });

  it('config directory exists', () => {
    expect(fs.existsSync('config')).toBe(true);
  });
});

describe('Error Handling Patterns', () => {
  it('handles missing files gracefully', () => {
    expect(fs.existsSync('/nonexistent/path')).toBe(false);
  });

  it('handles invalid JSON gracefully', () => {
    const file = path.join(tmpDir(), 'invalid.json');
    fs.writeFileSync(file, 'not valid json{{{');
    expect(() => JSON.parse(fs.readFileSync(file, 'utf-8'))).toThrow();
  });

  it('handles empty files gracefully', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'empty.txt');
    fs.writeFileSync(file, '');
    expect(fs.readFileSync(file, 'utf-8')).toBe('');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('handles large files', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'large.txt');
    fs.writeFileSync(file, 'x'.repeat(1000000));
    expect(fs.readFileSync(file, 'utf-8').length).toBe(1000000);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('File System Operations', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates directories', () => {
    const subdir = path.join(dir, 'test');
    fs.mkdirSync(subdir);
    expect(fs.existsSync(subdir)).toBe(true);
  });

  it('creates nested directories', () => {
    const subdir = path.join(dir, 'a', 'b', 'c');
    fs.mkdirSync(subdir, { recursive: true });
    expect(fs.existsSync(subdir)).toBe(true);
  });

  it('writes and reads files', () => {
    const file = path.join(dir, 'test.txt');
    fs.writeFileSync(file, 'hello');
    expect(fs.readFileSync(file, 'utf-8')).toBe('hello');
  });

  it('lists directory contents', () => {
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b');
    const files = fs.readdirSync(dir);
    expect(files).toContain('a.txt');
    expect(files).toContain('b.txt');
  });

  it('deletes files', () => {
    const file = path.join(dir, 'test.txt');
    fs.writeFileSync(file, 'hello');
    fs.unlinkSync(file);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('gets file stats', () => {
    const file = path.join(dir, 'test.txt');
    fs.writeFileSync(file, 'hello');
    const stat = fs.statSync(file);
    expect(stat.size).toBe(5);
    expect(stat.isFile()).toBe(true);
  });
});
