import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

interface PackageJson {
  scripts?: Record<string, string>;
}

// Pre-existing missing iOS release-lane scripts on root (copies only in apps/zavorth-cockpit/scripts/; see ADR-005).
const PRE_EXISTING_IOS_ALLOWLIST = new Set<string>([
  'scripts/ios-version.ts', // ADR-005: pre-existing missing on root
  'scripts/ios-sync-versioning.ts', // ADR-005: pre-existing missing on root
  'scripts/mobile-release-ref.ts', // ADR-005: pre-existing missing on root
  'scripts/ios-validate-app-store-ipa.sh', // ADR-005: pre-existing missing on root
  'scripts/ios-release-signing.mjs', // ADR-005: pre-existing missing on root
]);
function findMissingScriptRefs(scripts: Record<string, string>, baseDir: string = rootDir): string[] {
  const missing: string[] = [];
  const check = (loc: string, relScript: string, dirs: string[]): void => {
    if (!PRE_EXISTING_IOS_ALLOWLIST.has(relScript) && !dirs.some((d) => fs.existsSync(path.join(baseDir, d, relScript)))) missing.push(`${loc} -> ${relScript} (caminho inexistente)`);
  };
  for (const [k, cmd] of Object.entries(scripts)) {
    for (const m of cmd.matchAll(/(?:^|[\s"'`]|\.\/)(scripts\/[a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+)/g)) check(`package.json:${k}`, m[1], ['']);
  }
  const wfDir = path.join(baseDir, '.github', 'workflows'), pkgDir = path.join(baseDir, 'packaging'), fastfile = path.join(baseDir, 'apps', 'ios', 'fastlane', 'Fastfile');
  const files = [
    ...(fs.existsSync(wfDir) ? fs.readdirSync(wfDir).filter((n) => n.endsWith('.yml')).map((n) => path.join(wfDir, n)) : []),
    ...(fs.existsSync(pkgDir) ? fs.readdirSync(pkgDir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? fs.readdirSync(path.join(pkgDir, d.name)).filter((n) => n.endsWith('.sh')).map((n) => path.join(pkgDir, d.name, n)) : []) : []),
    ...(fs.existsSync(fastfile) ? [fastfile] : []),
  ];
  for (const f of files) {
    const rel = path.relative(baseDir, f).replaceAll('\\', '/'), text = fs.readFileSync(f, 'utf8'), isWf = rel.startsWith('.github/workflows/');
    const workDirs = isWf ? ['', ...Array.from(text.matchAll(/working-directory:\s*([^\s#]+)/g), (m) => m[1])] : [''];
    text.split(/\r?\n/).forEach((line, i) => {
      if (!isWf || /\brun:/.test(line)) for (const m of line.matchAll(/(?:^|[\s"'`]|\.\/)(scripts\/[a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+)/g)) if (!line.includes('*')) check(`${rel}:${i + 1}`, m[1], workDirs);
      if (rel === 'apps/ios/fastlane/Fastfile') for (const m of line.matchAll(/File\.join\(repo_root,\s*["']scripts["'],\s*["']([^"']+)["']\)/g)) check(`${rel}:${i + 1}`, `scripts/${m[1]}`, ['']);
    });
  }
  return missing;
}

function categorizeScript(name: string): string {
  if (name.startsWith('test') || name.startsWith('jest') || name.includes('coverage')) {
    return 'Testing & Quality Assurance';
  }
  if (name.startsWith('certify') || name.includes('canary') || name.includes('compliance')) {
    return 'Certification & Verification';
  }
  if (name.startsWith('runtime') || name.startsWith('start') || name.startsWith('agent') || name.startsWith('serve')) {
    return 'Runtime & Execution';
  }
  if (name.startsWith('ops') || name.startsWith('setup') || name.startsWith('clean') || name.startsWith('docker')) {
    return 'Operations & Tooling';
  }
  if (name.startsWith('build') || name.startsWith('compile') || name.startsWith('bundle')) {
    return 'Build & Compilation';
  }
  if (name.startsWith('lint') || name.startsWith('format') || name.startsWith('check')) {
    return 'Linting & Code Hygiene';
  }
  return 'Miscellaneous & Utility';
}

function generateIndex(): void {
  const packageJsonPath = path.join(rootDir, 'package.json');
  const packageJsonContent = fs.readFileSync(packageJsonPath, 'utf8');
  const pkg = JSON.parse(packageJsonContent) as PackageJson;

  const scripts = pkg.scripts || {};
  const entries = Object.entries(scripts);

  const categories = new Map<string, Array<{ name: string; command: string }>>();

  for (const [name, command] of entries) {
    const cat = categorizeScript(name);
    if (!categories.has(cat)) {
      categories.set(cat, []);
    }
    categories.get(cat)!.push({ name, command });
  }

  const lines: string[] = [
    '# Zavorth NPM Scripts Index',
    '',
    `This index provides a categorized overview of all ${entries.length} npm scripts defined in \`package.json\`.`,
    'Generated automatically by `scripts/generate-scripts-index.ts`.',
    '',
  ];

  // Desired ordering
  const order = [
    'Runtime & Execution',
    'Certification & Verification',
    'Testing & Quality Assurance',
    'Linting & Code Hygiene',
    'Build & Compilation',
    'Operations & Tooling',
    'Miscellaneous & Utility',
  ];

  for (const cat of order) {
    const list = categories.get(cat);
    if (!list || list.length === 0) continue;

    lines.push(`## ${cat} (${list.length})`);
    lines.push('');
    lines.push('| Script Name | Command |');
    lines.push('| --- | --- |');

    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of list) {
      // Escape pipe characters in commands
      const escapedCmd = item.command.replaceAll('|', '\\|');
      lines.push(`| \`npm run ${item.name}\` | \`${escapedCmd}\` |`);
    }
    lines.push('');
  }

  const outputPath = path.join(rootDir, 'docs', 'scripts-index.md');
  const newContent = lines.join('\n');

  if (process.argv.includes('--check')) {
    if (!fs.existsSync(outputPath)) {
      console.error(`[FAIL] ${outputPath} does not exist. Run 'npm run docs:scripts:generate' to create it.`);
      process.exit(1);
    }
    const existingContent = fs.readFileSync(outputPath, 'utf8');
    if (existingContent.trim() !== newContent.trim()) {
      console.error(`[FAIL] docs/scripts-index.md is out of sync with package.json scripts. Run 'npm run docs:scripts:generate' to update.`);
      process.exit(1);
    }
    const missingRefs = findMissingScriptRefs(scripts);
    if (missingRefs.length > 0) {
      for (const ref of missingRefs) console.error(`[FAIL] ${ref}`);
      process.exit(1);
    }
    console.log(`[PASS] docs/scripts-index.md is synchronized with all ${entries.length} package.json scripts.`);
    process.exit(0);
  }

  fs.writeFileSync(outputPath, newContent, 'utf8');
  console.log(`Generated ${outputPath} with ${entries.length} scripts across ${categories.size} categories.`);
}

generateIndex();
