import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const srcRoot = path.join(repoRoot, 'src');
const binRoot = path.join(repoRoot, 'bin');
const scriptsRoot = path.join(repoRoot, 'scripts');

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function walk(dir, extensions = ['.ts', '.js', '.mjs', '.sh']) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).flatMap((entry) => {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === 'dist-ops' ||
      entry === '.git' ||
      entry === '.next' ||
      entry.startsWith('.')
    ) {
      return [];
    }
    const fullPath = path.join(dir, entry);
    const stats = fs.statSync(fullPath);
    if (stats.isDirectory()) return walk(fullPath, extensions);
    return extensions.some((ext) => fullPath.endsWith(ext)) ? [fullPath] : [];
  });
}

const violations = [];

function recordViolation(file, line, message, codeSnippet) {
  violations.push({
    file: toPosix(path.relative(repoRoot, file)),
    line,
    message,
    snippet: codeSnippet ? codeSnippet.trim() : '',
  });
}

// 1. Check executable entrypoints (bin/ and shell scripts) for CRLF line endings (must be LF for Linux/Docker)
function checkShebangLineEndings() {
  const candidateFiles = [
    ...walk(binRoot, ['.js', '.mjs']),
    ...walk(scriptsRoot, ['.sh']),
  ];

  for (const filePath of candidateFiles) {
    try {
      const buffer = Buffer.alloc(128);
      const fd = fs.openSync(filePath, 'r');
      const bytesRead = fs.readSync(fd, buffer, 0, 128, 0);
      fs.closeSync(fd);
      const header = buffer.subarray(0, bytesRead).toString('latin1');
      if (header.startsWith('#!')) {
        const firstLineEnd = header.indexOf('\n');
        if (firstLineEnd !== -1 && header[firstLineEnd - 1] === '\r') {
          recordViolation(
            filePath,
            1,
            'CRLF line ending detected in executable shebang (must be LF for Linux/Docker portability)',
            header.slice(0, firstLineEnd),
          );
        }
      }
    } catch {
      // ignore unreadable files
    }
  }
}

// 2. Check exact case-sensitivity of relative imports in src/
function checkImportCaseSensitivity() {
  const tsFiles = walk(srcRoot, ['.ts', '.tsx']);
  const importPattern = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;

  // Directory listing cache to avoid repeated disk reads
  const dirCache = new Map();

  function getDirEntries(dir) {
    if (!dirCache.has(dir)) {
      try {
        dirCache.set(dir, new Set(fs.readdirSync(dir)));
      } catch {
        dirCache.set(dir, new Set());
      }
    }
    return dirCache.get(dir);
  }

  for (const file of tsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    let match;
    while ((match = importPattern.exec(content)) !== null) {
      const specifier = match[1];
      const dirOfFile = path.dirname(file);
      const targetPath = path.resolve(dirOfFile, specifier);
      const targetDir = path.dirname(targetPath);
      const targetBase = path.basename(targetPath);

      // Check if target directory exists on disk
      if (!fs.existsSync(targetDir)) continue;

      const entries = getDirEntries(targetDir);
      if (!entries || entries.size === 0) continue;

      // The import may have .js extension while disk file is .ts or .tsx
      const baseWithoutExt = targetBase.replace(/\.(js|mjs|cjs)$/, '');
      const possibleNames = [
        targetBase,
        `${baseWithoutExt}.ts`,
        `${baseWithoutExt}.tsx`,
        `${baseWithoutExt}.d.ts`,
        baseWithoutExt, // directory import
      ];

      const foundExact = possibleNames.some((name) => entries.has(name));
      if (!foundExact) {
        // Look for case mismatch
        const lowerPossibles = possibleNames.map((n) => n.toLowerCase());
        const matchedCasing = Array.from(entries).find((entry) =>
          lowerPossibles.includes(entry.toLowerCase()),
        );

        if (matchedCasing) {
          const line = content.slice(0, match.index).split(/\r?\n/).length;
          recordViolation(
            file,
            line,
            `Case-sensitivity mismatch in relative import: specifier "${specifier}" differs from disk file "${matchedCasing}"`,
            match[0],
          );
        }
      }
    }
  }
}

// 3. Check for raw POSIX signals and Unix shell commands without portability guard
function checkUnsafePlatformCalls() {
  const files = walk(srcRoot, ['.ts', '.tsx', '.js']);

  const unixCommands = ['cat ', 'grep ', 'export ', 'which '];

  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes('// platform-footgun: ok')) {
        continue;
      }

      // Check process.kill with raw POSIX signals without Windows portability guard
      // Note: childProcess.kill('SIGKILL') on ChildProcess instances is portable in Node.js
      // (Node internally handles Windows termination), but global process.kill(pid, 'SIGKILL')
      // directly invokes uv_kill and throws EINVAL on Windows unless guarded.
      if (
        /(?:^|[^a-zA-Z0-9_.])process\.kill\s*\(/.test(line) &&
        (line.includes("'SIGKILL'") || line.includes('"SIGKILL"'))
      ) {
        const startLine = Math.max(0, i - 12);
        const endLine = Math.min(lines.length, i + 6);
        const surroundingContext = lines.slice(startLine, endLine).join(' ');
        const hasWindowsGuard =
          surroundingContext.includes('win32') ||
          surroundingContext.includes('isWindows') ||
          surroundingContext.includes('process.platform');

        if (!hasWindowsGuard) {
          recordViolation(
            file,
            i + 1,
            'Global process.kill(pid, "SIGKILL") without Windows portability guard (throws EINVAL on Windows)',
            line,
          );
        }
      }

      // Check child_process invoking unix commands without portability guard
      if (line.includes('execSync(') || line.includes('exec(')) {
        for (const cmd of unixCommands) {
          if (line.includes(`'${cmd}`) || line.includes(`"${cmd}`) || line.includes(`\`${cmd}`)) {
            const startLine = Math.max(0, i - 10);
            const endLine = Math.min(lines.length, i + 5);
            const surroundingContext = lines.slice(startLine, endLine).join(' ');
            const hasWindowsGuard =
              surroundingContext.includes('win32') ||
              surroundingContext.includes('isWindows') ||
              surroundingContext.includes('process.platform');

            if (!hasWindowsGuard) {
              recordViolation(
                file,
                i + 1,
                `Potential Unix-only shell command "${cmd.trim()}" in child_process call without portability guard`,
                line,
              );
            }
          }
        }
      }
    }
  }
}

console.log('[platform-footguns] Auditing platform portability and Windows/POSIX invariants...');
checkShebangLineEndings();
checkImportCaseSensitivity();
checkUnsafePlatformCalls();

if (violations.length > 0) {
  console.error(`\n[platform-footguns] FAILED: ${violations.length} platform footgun violation(s) found:`);
  for (const v of violations.slice(0, 20)) {
    console.error(` - ${v.file}:${v.line} -> ${v.message}`);
    if (v.snippet) {
      console.error(`   snippet: ${v.snippet}`);
    }
  }
  if (violations.length > 20) {
    console.error(` ...and ${violations.length - 20} more.`);
  }
  process.exit(1);
}

console.log('[platform-footguns] PASS: Zero platform footguns detected across codebase.\n');
