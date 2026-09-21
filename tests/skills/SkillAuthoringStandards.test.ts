import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = process.cwd();
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');
const SKILL_LIBRARY_DIR = path.join(REPO_ROOT, 'skill-library');

const EXEMPT = new Map<string, string>([
  [
    'registry-ops-fixture',
    'signed CI/UI fixture for skill-registry ops, not a user-facing skill',
  ],
]);

type SkillFile = { dirName: string; filePath: string };

function listSkillFiles(root: string): SkillFile[] {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      dirName: entry.name,
      filePath: path.join(root, entry.name, 'SKILL.md'),
    }))
    .filter((skill) => fs.existsSync(skill.filePath));
}

function readFrontmatter(filePath: string): Record<string, string> | null {
  const raw = fs.readFileSync(filePath, 'utf8');
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const fields: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
    if (field) fields[field[1]] = field[2].trim();
  }
  return fields;
}

function readBodyNonEmptyLines(filePath: string): string[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  return body.split(/\r?\n/).filter((line) => line.trim().length > 0);
}

function readNameField(filePath: string): string | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const match = raw.match(/^name:\s*(.+)$/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

describe('SkillAuthoringStandards (canonical skills/)', () => {
  const skills = listSkillFiles(SKILLS_DIR);

  it('should find the canonical skills directory', () => {
    expect(fs.existsSync(SKILLS_DIR)).toBe(true);
    expect(skills.length).toBeGreaterThan(0);
  });

  it('should require name and description frontmatter on every skill', () => {
    const failures: string[] = [];
    for (const skill of skills) {
      if (EXEMPT.has(skill.dirName)) continue;
      const frontmatter = readFrontmatter(skill.filePath);
      if (!frontmatter?.name || !frontmatter?.description) {
        failures.push(`${skill.dirName}: missing name or description frontmatter`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('should require useful descriptions (bounded, one idea, terminal period)', () => {
    const failures: string[] = [];
    for (const skill of skills) {
      if (EXEMPT.has(skill.dirName)) continue;
      const description = readFrontmatter(skill.filePath)?.description ?? '';
      if (description.length < 12 || description.length > 280) {
        failures.push(`${skill.dirName}: description length ${description.length} outside 12-280`);
      } else if (!description.endsWith('.')) {
        failures.push(`${skill.dirName}: description must end with a period`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('should require skill name to match its directory', () => {
    const failures: string[] = [];
    for (const skill of skills) {
      if (EXEMPT.has(skill.dirName)) continue;
      const name = readFrontmatter(skill.filePath)?.name;
      if (name !== skill.dirName) {
        failures.push(`${skill.dirName}: frontmatter name is ${JSON.stringify(name)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('should require non-trivial bodies (no stubs)', () => {
    const failures: string[] = [];
    for (const skill of skills) {
      if (EXEMPT.has(skill.dirName)) continue;
      const lines = readBodyNonEmptyLines(skill.filePath);
      if (lines.length < 10) {
        failures.push(`${skill.dirName}: body has ${lines.length} non-empty lines, minimum 10`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('should document every exemption with a reason', () => {
    const failures: string[] = [];
    for (const [name, reason] of EXEMPT) {
      if (reason.length === 0) failures.push(`${name}: exemption without reason`);
      if (!fs.existsSync(path.join(SKILLS_DIR, name, 'SKILL.md'))) {
        failures.push(`exempt skill ${name} no longer exists; remove it from EXEMPT`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('should have no duplicate skill names across skills/ and skill-library/', () => {
    // Bulk-generated imports share boilerplate names and are quarantined from
    // the uniqueness ratchet until curator triage renames or merges them.
    const AUTO_GENERATED_QUARANTINE_PREFIX = 'auto_';
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    const register = (name: string | null, location: string) => {
      if (!name) return;
      const previous = seen.get(name);
      if (previous) duplicates.push(`${name}: ${previous} <-> ${location}`);
      else seen.set(name, location);
    };
    const isQuarantined = (location: string) =>
      location.split(path.sep).some((part) => part.startsWith(AUTO_GENERATED_QUARANTINE_PREFIX));
    for (const skill of skills) {
      const location = `skills/${skill.dirName}`;
      if (!isQuarantined(location)) {
        register(readFrontmatter(skill.filePath)?.name ?? null, location);
      }
    }
    if (fs.existsSync(SKILL_LIBRARY_DIR)) {
      const stack: string[] = [SKILL_LIBRARY_DIR];
      while (stack.length > 0) {
        const current = stack.pop() as string;
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          const full = path.join(current, entry.name);
          const location = path.relative(REPO_ROOT, full);
          if (entry.isDirectory()) {
            if (!isQuarantined(location)) stack.push(full);
          } else if (entry.name === 'SKILL.md') {
            register(readNameField(full), location);
          }
        }
      }
    }
    expect(duplicates).toEqual([]);
  });
});
