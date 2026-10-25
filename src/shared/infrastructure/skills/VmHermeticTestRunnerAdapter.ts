import * as vm from 'node:vm';
import ts from 'typescript';
import type { SkillTestRunnerPort } from '../../../domain/ecosystem/skills/domain/SkillAuditPorts.js';

/**
 * Hermetic in-memory Node VM runner for compiled CommonJS skill code.
 * Implements the domain SkillTestRunnerPort so any orchestrator can reuse it.
 */
export class VmHermeticTestRunnerAdapter implements SkillTestRunnerPort {
  public async run(testContent: string, implContent: string): Promise<{ passed: boolean; error?: string }> {
    try {
      const transpiledImpl = ts.transpileModule(implContent, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.Latest },
      }).outputText;

      const transpiledTest = ts.transpileModule(testContent, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.Latest },
      }).outputText;

      const sandboxExports: Record<string, unknown> = {};
      const sandboxModule = { exports: sandboxExports };

      const implContext = vm.createContext({
        exports: sandboxExports,
        module: sandboxModule,
        require: () => ({}),
        console,
      });
      vm.runInContext(transpiledImpl, implContext);

      let testFailed = false;
      let failureError = '';

      const testContext = vm.createContext({
        exports: {},
        module: { exports: {} },
        require: (mod: string) => {
          if (mod.includes('index')) return sandboxModule.exports;
          if (mod.includes('@jest/globals') || mod.includes('jest')) {
            return {
              describe: (_name: string, fn: () => void) => { fn(); },
              it: async (_desc: string, fn: () => Promise<void> | void) => {
                try {
                  await fn();
                } catch (err: unknown) {
                  testFailed = true;
                  failureError = err instanceof Error ? err.message : String(err);
                }
              },
              expect: (actual: unknown) => ({
                toBeDefined: () => {
                  if (actual === undefined) throw new Error('Expected value to be defined');
                },
                toBe: (expected: unknown) => {
                  if (actual !== expected) throw new Error(`Expected ${actual} to be ${expected}`);
                },
                toEqual: (expected: unknown) => {
                  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
                    throw new Error(`Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
                  }
                },
              }),
            };
          }
          return {};
        },
        describe: (_name: string, fn: () => void) => { fn(); },
        it: async (_desc: string, fn: () => Promise<void> | void) => {
          try {
            await fn();
          } catch (err: unknown) {
            testFailed = true;
            failureError = err instanceof Error ? err.message : String(err);
          }
        },
        expect: (actual: unknown) => ({
          toBeDefined: () => {
            if (actual === undefined) throw new Error('Expected value to be defined');
          },
          toBe: (expected: unknown) => {
            if (actual !== expected) throw new Error(`Expected ${actual} to be ${expected}`);
          },
        }),
      });

      vm.runInContext(transpiledTest, testContext);

      if (testFailed) {
        return { passed: false, error: failureError };
      }
      return { passed: true };
    } catch (err: unknown) {
      return { passed: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
