const fs = require('node:fs');
const path = require('node:path');

function nonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function sanitizeTestResults(results, rootDir) {
  return results.testResults.map((testResult) => {
    const relativePath = path.relative(rootDir, testResult.testFilePath).replace(/\\/g, '/');
    if (!relativePath || relativePath.startsWith('../') || path.isAbsolute(relativePath)) {
      throw new Error('A Jest test path escapes the repository root.');
    }
    const perfDuration = testResult.perfStats?.runtime;
    const fallbackDuration = Number(testResult.perfStats?.end) - Number(testResult.perfStats?.start);
    const durationMs = Number.isFinite(perfDuration) && perfDuration >= 0
      ? perfDuration
      : Math.max(0, Number.isFinite(fallbackDuration) ? fallbackDuration : 0);
    const passed = nonNegativeInteger(testResult.numPassingTests);
    const failed = nonNegativeInteger(testResult.numFailingTests);
    const pending = nonNegativeInteger(testResult.numPendingTests);
    const todo = nonNegativeInteger(testResult.numTodoTests);
    const testCounts = {
      total: passed + failed + pending + todo,
      passed,
      failed,
      pending,
      todo,
    };
    return {
      path: relativePath,
      status: testResult.testExecError || testCounts.failed > 0
        ? 'failed'
        : testResult.skipped || testCounts.total === 0 ? 'skipped' : 'passed',
      durationMs,
      testCounts,
    };
  });
}

class SanitizedJestReporter {
  onRunComplete(_contexts, results) {
    const outputPath = process.env.ZAVORTH_JEST_FILE_METRICS;
    if (!outputPath) {
      return;
    }
    const payload = {
      schemaVersion: 1,
      kind: 'test-governance.jest-files',
      files: sanitizeTestResults(results, process.cwd()),
    };
    const absolutePath = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    const temporaryPath = `${absolutePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, { flag: 'wx' });
    fs.renameSync(temporaryPath, absolutePath);
  }
}

module.exports = SanitizedJestReporter;
module.exports.sanitizeTestResults = sanitizeTestResults;
