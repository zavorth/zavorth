import path from 'path';
import fs from 'fs';
import { SafeModificationService } from '../../../src/application/services/SafeModificationService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('SafeModificationService', () => {
  it('blocks writes outside the project root before validating syntax', async () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root');
    const service = new SafeModificationService(projectRoot);
    const validateSyntax = jest.spyOn(asPartial(service), 'validateSyntax');

    const result = await service.safeApply('../outside.ts', 'export const value = 1;');

    expect(result.success).toBe(false);
    expect(result.reason).toContain('outside the project root');
    expect(validateSyntax).not.toHaveBeenCalled();
  });

  it('applies safe writes inside the project root when validation passes', async () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-apply');
    const targetFile = path.join(projectRoot, 'src', 'dummy.ts');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, 'export const initialValue = 1;\n', 'utf8');

    const service = new SafeModificationService(projectRoot);
    jest.spyOn(asPartial(service), 'validateSyntax').mockReturnValue({ passes: true, output: '' });
    jest.spyOn(asPartial(service), 'requestHostBackup').mockResolvedValue(undefined);

    const result = await service.safeApply('src/dummy.ts', 'export const initialValue = 2;\n');

    expect(result.success).toBe(true);
    expect(fs.readFileSync(targetFile, 'utf8')).toContain('initialValue = 2');
  });

  it('routes .ps1 candidates through the PowerShell validator', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-ps1');
    const service = new SafeModificationService(projectRoot);
    const powerShellValidator = jest
      .spyOn(asPartial(service), 'validatePowerShellSyntax')
      .mockReturnValue({ passes: true, output: '' });

    const result = service.validateCandidate('scripts/launch-zavorth-supervised.ps1', 'Write-Host "ok"\n');

    expect(powerShellValidator).toHaveBeenCalled();
    expect(result).toEqual({ passes: true, output: '' });
  });

  it('validates .ts candidates read-only: real file untouched, no temp residue', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-readonly');
    const targetFile = path.join(projectRoot, 'src', 'sample.ts');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, 'export const value = 1;\n', 'utf8');
    const before = fs.statSync(targetFile);

    const service = new SafeModificationService(projectRoot);

    const invalid = service.validateCandidate('src/sample.ts', 'export const value = ;\n');
    expect(invalid.passes).toBe(false);
    expect(invalid.output).toMatch(/error TS/);

    const valid = service.validateCandidate('src/sample.ts', 'export const value = 2;\n');
    expect(valid.passes).toBe(true);

    const after = fs.statSync(targetFile);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('export const value = 1;\n');
    expect(after.mtimeMs).toBe(before.mtimeMs);

    // The old implementation staged `${targetFile}.tmp.ts` next to the real
    // file and rewrote the real path; both must never happen anymore.
    expect(fs.existsSync(`${targetFile}.tmp.ts`)).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, 'tmp'))).toBe(false);
  });

  it('validates .json candidates in memory without writing anything to disk', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-json');
    const targetFile = path.join(projectRoot, 'config', 'app.json');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, '{"a":1}', 'utf8');
    const before = fs.statSync(targetFile);

    const service = new SafeModificationService(projectRoot);

    const invalid = service.validateCandidate('config/app.json', '{"a":');
    expect(invalid.passes).toBe(false);
    expect(invalid.output).toMatch(/JSON invalid/);

    const valid = service.validateCandidate('config/app.json', '{"a":2}');
    expect(valid.passes).toBe(true);

    const after = fs.statSync(targetFile);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('{"a":1}');
    expect(after.mtimeMs).toBe(before.mtimeMs);
  });

  it('validates .md docs candidates in memory: valid passes, empty fails, real file untouched', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-md');
    const targetFile = path.join(projectRoot, 'docs', 'guide.md');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, '# Original\n', 'utf8');
    const before = fs.statSync(targetFile);

    const service = new SafeModificationService(projectRoot);

    const valid = service.validateCandidate('docs/guide.md', '# Updated guide\n\nDocs tier works.\n');
    expect(valid.passes).toBe(true);

    const empty = service.validateCandidate('docs/guide.md', '   ');
    expect(empty.passes).toBe(false);
    expect(empty.output).toMatch(/Markdown content is empty/);

    const after = fs.statSync(targetFile);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('# Original\n');
    expect(after.mtimeMs).toBe(before.mtimeMs);
  });

  it('validates .yml and .yaml docs candidates in memory: valid passes, broken fails', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-yaml');
    const service = new SafeModificationService(projectRoot);

    const validYml = service.validateCandidate('config/pack.yml', 'name: pack-a\nversion: 0.2.0\n');
    expect(validYml.passes).toBe(true);

    const validYaml = service.validateCandidate('config/pack.yaml', 'name: pack-a\n');
    expect(validYaml.passes).toBe(true);

    const broken = service.validateCandidate('config/pack.yaml', 'name: "unclosed quote\n');
    expect(broken.passes).toBe(false);
    expect(broken.output).toMatch(/YAML invalid/);
  });

  it('still fails closed for extensions without any validator', () => {
    const projectRoot = path.join(__dirname, 'tmp', 'safe-mod-root-unknown');
    const service = new SafeModificationService(projectRoot);

    const result = service.validateCandidate('assets/logo.png', 'binary-ish');

    expect(result.passes).toBe(false);
    expect(result.output).toMatch(/no safe validator/);
  });
});
