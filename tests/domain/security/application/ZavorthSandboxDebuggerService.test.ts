import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthSandboxDebuggerService } from '../../../../src/domain/security/application/ZavorthSandboxDebuggerService.js';


describe('ZavorthSandboxDebuggerService', () => {
  let tempDir = '';
  let mockToolPath = '';

  beforeEach(() => {
    // Hermetic: the candidate file lives outside the checkout, so the suite
    // never mutates the repository it runs from.
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sandbox-debugger-'));
    mockToolPath = path.join(tempDir, 'MockTool.ts');
    fs.writeFileSync(
      mockToolPath,
      `export class MockTool {
        public execute() {
          return "original";
        }
      }`,
      'utf-8'
    );
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('applies changes successfully for valid TypeScript code', () => {
    const validCode = `export class MockTool {
      public execute() {
        return "repaired";
      }
    }`;

    // tsc --noEmit won't report errors since the new code compiles fine
    const result = ZavorthSandboxDebuggerService.validateAndApply(mockToolPath, validCode);
    
    expect(result).toBe(true);
    expect(fs.readFileSync(mockToolPath, 'utf-8')).toBe(validCode);
  });

  it('rolls back changes and returns false for syntactically invalid TypeScript code', () => {
    const invalidCode = `export class MockTool {
      public execute() {
        return "repaired"
        // Missing closing braces and syntax error
    `;

    const result = ZavorthSandboxDebuggerService.validateAndApply(mockToolPath, invalidCode);

    expect(result).toBe(false);
    // Should have rolled back to original content
    expect(fs.readFileSync(mockToolPath, 'utf-8')).toContain('original');
  });
});
