import fs from 'fs';
import os from 'os';
import path from 'path';
import { FileInspectionService } from '../../../../src/domain/workspace/application/FileInspectionService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('FileInspectionService', () => {
  it('compares two text files and returns a compact diff summary', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-inspect-compare-'));
    const left = path.join(tempDir, 'left.txt');
    const right = path.join(tempDir, 'right.txt');
    fs.writeFileSync(left, 'linha 1\nlinha 2\n', 'utf8');
    fs.writeFileSync(right, 'linha 1\nlinha 3\n', 'utf8');

    try {
      const service = new FileInspectionService({
        workspaceDir: tempDir,
        workspaceRootDir: tempDir,
      });

      const plan = await service.prepare(`compare "${left}" and "${right}"`);

      expect(plan.kind).toBe('result');
      expect((asPartial(plan)).text).toContain('Comparison between left.txt and right.txt');
      expect((asPartial(plan)).text).toContain('-linha 2');
      expect((asPartial(plan)).text).toContain('+linha 3');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('lists changed files using natural time filters', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-inspect-changes-'));
    const recent = path.join(tempDir, 'recent.html');
    fs.writeFileSync(recent, '<html></html>', 'utf8');
    fs.utimesSync(recent, new Date(), new Date());

    try {
      const service = new FileInspectionService({
        workspaceDir: tempDir,
        workspaceRootDir: tempDir,
      });

      const plan = await service.prepare('what changed today in workspace');

      expect(plan.kind).toBe('result');
      expect((asPartial(plan)).text).toContain('Items found in Workspace');
      expect((asPartial(plan)).text).toContain('recent.html');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('requests permission when the explicit path exists outside the allowed roots', async () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-inspect-workspace-'));
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-inspect-outside-'));
    const outsideFile = path.join(outsideDir, 'outside.html');
    fs.writeFileSync(outsideFile, '<html>outside</html>', 'utf8');

    try {
      const service = new FileInspectionService({
        workspaceDir,
        workspaceRootDir: workspaceDir,
      });

      const plan = await service.prepare(`compare "${outsideFile}" and "${outsideFile}"`);

      expect(plan.kind).toBe('permission');
      expect((asPartial(plan)).requestedPath).toBe(outsideDir);
      expect((asPartial(plan)).reason).toContain('local Zavorth inspection');
    } finally {
      fs.rmSync(workspaceDir, { recursive: true, force: true });
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });
});
