/**
 * Fails the build when the legacy memory paths come back.
 *
 * The memory plane has one owner: the scope. The old shapes are gone — a
 * scope derived from the last path segment, a scope rewritten every turn
 * ("the last scope seen"), a workspace hint on a recall, a filter where a
 * null scope means global, a legacy gateway resolver, a single vector
 * collection shared by every project, a parallel learning store, an orphan
 * `memory-repair` command. Every one of them was a way for a memory to leak
 * across projects, and every one of them has a replacement.
 *
 *   npx tsx scripts/check-memory-legacy-purge.ts        (verify, exit 1 on residue)
 *
 * The gate is textual on purpose: a rule that only the compiler can see
 * cannot catch a string that reaches the database at runtime. It reads the
 * tree the way the runtime reads it — the code, not the history.
 *
 * The tree it reads is the **tracked** one (`git ls-files`): the code the
 * repository ships. A local build leaves compiled JavaScript beside the
 * sources (the repository ignores every `.js` under `src/`), and a gate that
 * read the disk would answer for files nobody ships — and would fail the
 * build of whoever happens to hold a stale build on the machine. The tracked
 * tree also makes the gate hermetic: the same commit gives the same answer
 * in a workstation and in the CI.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The extensions that can carry a rule into the runtime. */
const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.py'] as const;

/**
 * The tree the purge covers.
 *
 * `docs/` is the history of the purge — it names the residues on purpose —
 * and it is not code. `node_modules`, `dist` and `coverage` are build
 * output, not the tree.
 */
const TREE_ROOTS = ['src', 'tests', 'scripts', 'sdk', 'apps', 'packages'] as const;

/**
 * The memory plane: the subject of the purge.
 *
 * The markers are checked here, and only here: a word like "legacy" in an
 * unrelated subsystem is a word, while a word like "legacy" in the memory
 * plane is a path that survived its replacement.
 */
const MEMORY_ROOTS = ['src/domain/memory', 'src/contracts/memory'] as const;

/**
 * The recall surfaces: everywhere a recall can be asked for.
 *
 * A hint that reaches a recall is a hint that can point a recall at another
 * project, so the rule follows the recall, not the directory that happens to
 * hold the type.
 */
const RECALL_ROOTS = [...MEMORY_ROOTS, 'src/api/public', 'sdk/typescript/src'] as const;

/** The gate names the residues to look for; it cannot be its own residue. */
const SELF_PATH = 'scripts/check-memory-legacy-purge.ts';

type Rule = {
  /** What the residue is, in the words of the owner. */
  label: string;
  /** The literal that must not survive. */
  needle: string;
  /** The roots the rule reads. */
  roots: readonly string[];
  /**
   * When present, the line may carry the needle only if it also carries
   * this text. It is the single exception of the gate: the one line that
   * removes the residue is allowed to name it.
   */
  allowedWhenLineContains?: string;
};

const RULES: readonly Rule[] = [
  {
    label: 'the scope derived from the last path segment',
    needle: 'deriveWorkspaceScope',
    roots: TREE_ROOTS,
  },
  {
    label: 'the "last scope seen" rule (the scope rewritten every turn)',
    needle: 'workspaceScopeBySession',
    roots: TREE_ROOTS,
  },
  {
    label: 'the filter where a null scope means global',
    needle: 'workspaceScopeFilter',
    roots: TREE_ROOTS,
  },
  {
    label: 'the workspace hint on a recall (the scope decides, never a caller)',
    needle: 'workspaceHint',
    roots: RECALL_ROOTS,
  },
  {
    label: 'the legacy gateway workspace resolver',
    needle: 'resolveLegacyUnifiedGatewayWorkspaceContext',
    roots: TREE_ROOTS,
  },
  {
    label: 'the single vector collection shared by every project',
    needle: 'mnemos_vault',
    roots: TREE_ROOTS,
  },
  {
    label: 'the global scope of the old memory (there is no global scope)',
    needle: 'legacy-global',
    roots: TREE_ROOTS,
  },
  {
    label: 'the orphan doctor suggestion (the real command is zavorth doctor --fix)',
    needle: 'memory-repair',
    roots: TREE_ROOTS,
  },
  {
    label: 'the parallel learning store (the memory plane has one owner)',
    needle: 'zavorth_learning_memory',
    roots: TREE_ROOTS,
    allowedWhenLineContains: 'DROP TABLE IF EXISTS',
  },
];

/**
 * The markers of a path that survived its replacement.
 *
 * `@deprecated` and `TODO-legacy` are the explicit annotations. `compat` and
 * `legacy` are matched as whole words: "forward-compatible" is a property of
 * an interface, "forward-compat" is a path that nobody owns.
 */
const MEMORY_MARKERS: readonly { label: string; pattern: RegExp }[] = [
  { label: 'the "@deprecated" annotation', pattern: /@deprecated/u },
  { label: 'the "TODO-legacy" marker', pattern: /TODO-legacy/u },
  { label: 'the word "compat" (a path that kept the old shape)', pattern: /\bcompat\b/iu },
  { label: 'the word "legacy" (a path that kept the old shape)', pattern: /\blegacy\b/iu },
];

type Residue = {
  rule: string;
  file: string;
  line: number;
  text: string;
};

/** Whether a tracked path belongs to the root of a rule. */
const underRoot = (file: string, root: string): boolean => file === root || file.startsWith(`${root}/`);

/** Whether a tracked path is code that can carry a rule into the runtime. */
const isCode = (file: string): boolean =>
  CODE_EXTENSIONS.includes(path.posix.extname(file) as (typeof CODE_EXTENSIONS)[number]);

/**
 * The tracked files of the tree the purge covers.
 *
 * `git ls-files` answers for the index: the files the repository ships. A
 * file that is tracked but gone from the working tree is not read — the tree
 * the gate judges is the one on the disk.
 */
const trackedFiles = (): string[] => {
  const output = execFileSync('git', ['ls-files', '-z', '--', ...TREE_ROOTS], {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  return output.split('\0').filter((entry) => entry.length > 0);
};

/** The lines of every tracked file, read once. */
const readTree = (files: readonly string[]): Map<string, string[]> => {
  const lines = new Map<string, string[]>();
  for (const file of files) {
    const absolute = path.join(projectRoot, file);
    const content = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8').split(/\r?\n/u) : [];
    lines.set(file, content);
  }
  return lines;
};

const scan = (): Residue[] => {
  const residues: Residue[] = [];
  const files = trackedFiles().filter((file) => file !== SELF_PATH);
  const lines = readTree(files);

  for (const rule of RULES) {
    for (const file of files) {
      if (!isCode(file)) {
        continue;
      }
      if (!rule.roots.some((root) => underRoot(file, root))) {
        continue;
      }
      (lines.get(file) ?? []).forEach((text, index) => {
        if (!text.includes(rule.needle)) {
          return;
        }
        if (rule.allowedWhenLineContains && text.includes(rule.allowedWhenLineContains)) {
          return;
        }
        residues.push({
          rule: rule.label,
          file,
          line: index + 1,
          text: text.trim(),
        });
      });
    }
  }

  for (const file of files) {
    if (!MEMORY_ROOTS.some((root) => underRoot(file, root))) {
      continue;
    }
    if (isCode(file)) {
      (lines.get(file) ?? []).forEach((text, index) => {
        for (const marker of MEMORY_MARKERS) {
          if (!marker.pattern.test(text)) {
            continue;
          }
          residues.push({
            rule: marker.label,
            file,
            line: index + 1,
            text: text.trim(),
          });
        }
      });
    }
    const name = path.posix.basename(file);
    if (!name.match(/legacy|compat|deprecated/iu)) {
      continue;
    }
    residues.push({
      rule: 'the name of a file that keeps a dead path alive',
      file,
      line: 0,
      text: name,
    });
  }

  return residues;
};

let residues: Residue[];
try {
  residues = scan();
} catch (error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[memory-legacy-purge] FAIL: the tracked tree could not be read.');
  console.error(`  ${message}`);
  console.error('  The gate judges the files the repository ships; run it inside the repository.');
  process.exit(1);
}

if (residues.length > 0) {
  console.error('[memory-legacy-purge] FAIL: the legacy memory paths came back.');
  for (const item of residues) {
    console.error(`  ${item.file}:${item.line} - ${item.rule}`);
    console.error(`    ${item.text}`);
  }
  console.error(
    `[memory-legacy-purge] ${residues.length} residue(s). The memory plane has one owner: the scope.`,
  );
  process.exit(1);
}

console.log(
  `[memory-legacy-purge] OK: ${RULES.length} legacy rules and ${MEMORY_MARKERS.length} memory markers hold; the memory plane has one owner: the scope.`,
);
