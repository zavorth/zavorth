import { exec } from 'node:child_process';
import type {
  WorkspaceDiffHunk,
  WorkspaceDiffItem,
  WorkspaceGetDiffResult,
} from '../../src/core/contracts/IpcContracts.js';

const GIT_MAX_BUFFER = 4 * 1024 * 1024;

function runGit(command: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(command, { cwd, maxBuffer: GIT_MAX_BUFFER }, (error, stdout, stderr) => {
      if (error) {
        const detail = stderr.trim() || error.message;
        reject(new Error(`Git command failed (${command}): ${detail}`));
        return;
      }
      resolve(stdout);
    });
  });
}

function parseGitUnifiedDiff(diffOutput: string): WorkspaceDiffItem[] {
  const items: WorkspaceDiffItem[] = [];
  const fileChunks = diffOutput.split(/^diff --git /m);

  for (const chunk of fileChunks) {
    if (!chunk.trim()) continue;
    const lines = chunk.split('\n');
    const headerLine = lines[0] || '';
    const match = headerLine.match(/a\/(.+?)\s+b\/(.+)/);
    const fileName = match ? match[2].trim() : (lines[0].split(' ').pop() || 'unknown');

    let additions = 0;
    let deletions = 0;
    const hunks: WorkspaceDiffHunk[] = [];
    let currentOldLine = 1;
    let currentNewLine = 1;

    for (let index = 1; index < lines.length; index++) {
      const line = lines[index];
      if (line.startsWith('@@ ')) {
        const rangeMatch = line.match(/@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/);
        if (rangeMatch) {
          currentOldLine = parseInt(rangeMatch[1], 10);
          currentNewLine = parseInt(rangeMatch[2], 10);
        }
        continue;
      }
      if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('index ')) continue;

      if (line.startsWith('+')) {
        additions++;
        hunks.push({ oldLine: currentOldLine, newLine: currentNewLine, type: 'add', content: line.slice(1) });
        currentNewLine++;
      } else if (line.startsWith('-')) {
        deletions++;
        hunks.push({ oldLine: currentOldLine, newLine: currentNewLine, type: 'del', content: line.slice(1) });
        currentOldLine++;
      } else if (line.startsWith(' ')) {
        hunks.push({ oldLine: currentOldLine, newLine: currentNewLine, type: 'context', content: line.slice(1) });
        currentOldLine++;
        currentNewLine++;
      }
    }

    if (hunks.length > 0 || additions > 0 || deletions > 0) {
      items.push({ file: fileName, additions, deletions, hunks });
    }
  }

  return items;
}

export type GitCommandRunner = (command: string, cwd: string) => Promise<string>;

/** Returns Git facts only when every required command completed successfully. */
export async function getWorkspaceGitDiff(
  cwd: string,
  runCommand: GitCommandRunner = runGit,
): Promise<WorkspaceGetDiffResult> {
  const branch = (await runCommand('git rev-parse --abbrev-ref HEAD', cwd)).trim();
  if (!branch) throw new Error('Git command returned an empty branch name');

  let output = await runCommand('git diff HEAD', cwd);
  if (!output.trim()) output = await runCommand('git diff', cwd);

  const files = parseGitUnifiedDiff(output);
  return {
    branch,
    files,
    totalAdditions: files.reduce((total, file) => total + file.additions, 0),
    totalDeletions: files.reduce((total, file) => total + file.deletions, 0),
  };
}
