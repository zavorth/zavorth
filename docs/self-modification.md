# Self-Modification

Self-modification lets Zavorth propose changes to its own workspace without
turning every chat message into a write operation.

## Rule

Preview first. Apply only after policy and approval.

## Safe Flow

1. The user asks for a change.
2. Zavorth prepares a preview or diff. The preview itself never writes the
   real workspace (see [Preview is read-only](#preview-is-read-only)).
3. Policy checks path, file type, risk and workspace scope.
4. The user approves the exact change.
5. Zavorth applies, records an apply receipt in the history directory, and can
   roll back from that receipt.

## What Should Be Blocked

- writes outside the approved workspace;
- stale previews;
- unsupported file types;
- hidden command execution;
- secret exposure;
- changes that do not match the approved preview;
- free-text chat that tries to apply without a structured command.

## Why This Matters

Zavorth can be powerful without being reckless. The user should get help editing
code and docs, but the runtime should keep a clear boundary between suggestion,
preview and mutation.

## Commands

- `preview` is the default mode and never writes to the file:
  `/selfmod <relative_file> -- <instruction>`
- `goal` specifies a self-modification goal to perform:
  `/selfmod goal -- <goal>`
- `apply` is not a chat subcommand. Approving a preview resolves through the
  card buttons or `/approve <permission_id>`, and the mutation runs as a
  post-approval effect. The CLI keeps `zavorth selfmod apply <previewId> --yes`
  as the operator's local decision recorded in the central system.
- `rollback` reverts a change by `change_id`:
  `/selfmod rollback <change_id>`

`/selfmodify` is an alias of `/selfmod` and resolves to the same command pack on
every chat surface.

## Surfaces

All surfaces route to the same `SelfModificationCommandService`, so policy,
journal and receipts behave identically everywhere:

- **Chat (Telegram and shared surfaces):** structured `/selfmod` commands (and
  the `/selfmodify` alias) cover preview, goal and rollback. Approvals resolve
  through the card buttons or `/approve <permission_id>`; free-text chat never
  applies anything.
- **Gateway control socket:** the `command.exec` method runs the same slash
  commands (`/selfmod ...`) through the shared-surface workflow governance.
- **CLI (`zavorth selfmod`):**
  `zavorth selfmod preview --file <relativePath> --instruction "<text>"`,
  `zavorth selfmod preview --goal "<objective>"`,
  `zavorth selfmod apply <previewId> [--yes]`,
  `zavorth selfmod rollback <changeId> [--yes]` and
  `zavorth selfmod history [--last <n>]`. Non-interactive apply/rollback requires
  `--yes`, and the command exits non-zero when the operation fails. Core
  `src/**` previews are fail-closed from the CLI — use an approved surface for
  core changes.
- **LLM tools:** `selfmod.preview`, `selfmod.apply` and `selfmod.rollback`.
  Apply and rollback are exposed as dangerous, approval-driven tools: the
  natural agent loop only creates a proposal, and the supervised runtime
  executes the mutation after the operator approves it.

## Preview is read-only

Previews never write the real workspace:

- Proposed contents are validated inside the `SelfModificationValidationSandbox`.
  Staged copies live under `tmp/selfmod-validation/<runId>/` and are always
  removed at the end — even when validation fails. JSON, Markdown and YAML
  candidates are checked in memory and never touch the disk.
- Reviewable shadow copies are written under `tmp/selfmod-shadow-workspaces/`,
  never over the real files.
- Preview artifacts are stored under `tmp/selfmod-previews/` and
  `tmp/selfmod-goal-previews/`.

## Supported file types

| Extension | Preview and apply validation |
| --------- | ------------------------------------------- |
| `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs` | Sandbox typecheck (syntax + types) |
| `.json` | In-memory JSON parse |
| `.ps1` | PowerShell Parser (plus PSScriptAnalyzer when installed) over a sandbox copy |
| `.md` | Non-empty UTF-8 text check |
| `.yml`, `.yaml` | In-memory YAML parse |

The docs tier (`.md`, `.yml`, `.yaml`) works end to end: previews validate the
content, apply re-validates it, and rollback restores it from the receipt.
Anything outside this list is denied by the path policy before a preview is
created.

## Multi-file preview

Structured multi-file / multi-hunk packs share **one** `preview_id` and an atomic
rollback plan (reverse-order restore of previous contents).

API (programmatic / agent tool surface):

```ts
await selfmod.createMultiFilePreview({
 requestedBy: 'operator',
 summary: 'Add skill pack files via selfmod',
 files: [
  { relativePath: 'skills/my-pack/SKILL.md', content: '...' },
  { relativePath: 'skills/my-pack/manifest.json', content: '...' },
 ],
 // optional apply gate:
 validationCommands: ['npm run test -- --testPathPattern=Skill'],
});
// review diffs → approve via the card buttons or /approve <permission_id>
// optional: /selfmod rollback <change_id>
```

### Golden path: add a skill pack via selfmod

1. Prepare contents for `skills/<id>/SKILL.md` (+ optional `manifest.json`).
2. `createMultiFilePreview({ files: [...] })` → note `preview_id`.
3. Review `diffSummary` / shadow workspace under `tmp/selfmod-shadow-workspaces/`.
4. Approve via the card buttons or `/approve <permission_id>`; the mutation runs
   as a post-approval effect.
5. Receipt under `data/runtime/selfmod-history/<change_id>.json`.
6. Optional promote for _learned drafts_: `zavorth learn promote <id> --kind skill`
 (never auto-promote). Apply success may include a promote hint when paths are under `skills/` or `plugins/`.

## Path policy

Config: `config/selfmod-path-policy.json`

| Paths | Tier | Notes |
| ----------------------------------------------------------------------------------------------- | -------- | ------------------------------------------- |
| `skills/**`, `plugins/**`, `docs/**`, `config/**` (incl. `*sources*`), `tests/**`, `scripts/**` | standard | Default allow |
| `src/**` | core | Requires **BUILD** mode + **owner/trusted** |
| `node_modules/**`, `.env*`, `data/secrets/**`, `dist/**` | blocked | Always denied |

The policy is fail-closed: a path or extension that is not explicitly allowed
is denied before any preview is created.

Standard-tier previews skip the deep changeset validation pass so
skill/plugin/docs packs stay fast; core `src/**` changesets still run the
sandbox typecheck when previewed.

## Validation gate on apply

Optional `validationCommands[]` on the multi-file preview (or policy
`requireValidationCommandsOnApply` + `validationCommands` in config).

- Run **before** any disk mutation.
- Allowlisted binaries only: `node`, `npm`, `npx`, `pnpm`, `yarn`.
- Failure blocks apply; no partial writes.

## Policy & Security

- Chat `rollback` is restricted to `owner` or `trusted` users; chat surfaces no
  `apply` subcommand. The CLI keeps `zavorth selfmod apply <previewId> --yes`
  as a local operator decision recorded in the central system.
- Chat-surface mutation of core paths requires a private chat and requires `BUILD` mode. Fail-closed applies: without the right mode and role, core previews are denied instead of relaxed, and the requester must be owner or trusted.
- Free-text chat does **not** apply; approvals resolve through the card buttons
  or `/approve <permission_id>`.
- Rollback is specular: a file is reverted only while it still mirrors the
  applied receipt exactly. Files edited after the apply are preserved and
  reported as `skippedConflicts` instead of being overwritten.

## Receipts, journal and history semantics

- Every apply writes a receipt:
  `data/runtime/selfmod-history/<change_id>.json` — fields include `previewId`,
  `changes[]` (previous/next content and hashes), and everything
  `/selfmod rollback <change_id>` needs.
- Every rollback writes its own receipt:
  `data/runtime/selfmod-history/rollback-<change_id>.json` with
  `kind: "rollback"`, referencing the applied change id, the per-file outcome,
  the skipped conflicts and the lifecycle traces. The original apply receipt is
  never modified.
- Every operation — preview, apply and rollback, including blocked attempts —
  appends an entry to the append-only daily journal:
  `data/runtime/selfmod-journal/journal-YYYY-MM-DD.jsonl`. Override the
  directory with `ZAVORTH_SELFMOD_JOURNAL_DIR`.

## Related

- [Security](/docs/security.md)
- [Operations](/docs/operations.md)
- [Troubleshooting](/docs/troubleshooting.md)
- [Ecosystem extension packs](/docs/product/ecosystem-extension-packs.md)
- [Experience skill promote](/docs/product/experience-skill-learning-loop.md)
