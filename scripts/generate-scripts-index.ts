import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

interface PackageJson {
  scripts?: Record<string, string>;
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
  fs.writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.log(`Generated ${outputPath} with ${entries.length} scripts across ${categories.size} categories.`);
}

generateIndex();
