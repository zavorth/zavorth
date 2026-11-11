# ADR: Provenance is measured in blocks, not in a share of identical lines

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The plan for the unification asks for a mechanical gate: measure every new
file against the reference repositories and fail the build when a file passes
a threshold of verbatim lines. The draft threshold was 20% of identical
lines, measured against hermes, deepseek and openclaw.

The intent is stated plainly in the plan: without such a gate, "applying it
our own way" is only an intention.

The first implementation measured the share of identical lines and failed
immediately, on two files that no one had copied:

- `packages/zavorth-ui/src/motion/motion.css` at 30,8%;
- `apps/zavorth-desktop/src/styles.css` at 28,3%.

The shared lines were language boilerplate: `transform: translateY(0)`,
`@-media (prefers-reduced-motion: reduce) {`, `::-webkit-scrollbar-thumb {`,
`-webkit-font-smoothing: antialiased`. Two files that both declare a scrollbar
thumb share a declaration; they do not share authorship.

## Alternatives considered

1. **Keep the ratio, and exclude boilerplate lines from the denominator.**
   Rejected: a real stylesheet is *mostly* declarations. Excluding them makes
   the metric nearly blind to the one case where a whole file is likely to be
   copied — a stylesheet.
2. **Keep the ratio, and exempt CSS files.** Rejected: the exemption is
   exactly the hole.
3. **Measure the share of identical lines, per language.** Rejected: a metric
   that changes meaning per file type is not a metric anyone can reason about.
4. **Measure the longest contiguous run of identical lines.** Chosen.

## Decision

The gate measures the **longest contiguous run** of significant lines that a
file shares with a reference, in the same order.

A copy leaves a block: the same lines, next to each other, in the same
sequence. Independent reinvention leaves the same *declarations* scattered
across a file, and those are not evidence of anything.

The threshold is eight consecutive significant lines, and it only rises. A
baseline update is refused while the tree still carries a violation, so the
ratchet can never be used to absorb a copy.

The comparison is inverted: the surfaces we authored are indexed, and every
reference file is streamed against that small index. The references hold
millions of lines, so indexing them would cost gigabytes.

The gate covers five references — hermes-agent, dsh, harness-studio,
deepseek-harness and openclaw — and every file of the shared surfaces, not
only the new ones.

## Consequences

- The metric detects a copy in any language, including the CSS where a
  ratio of declarations is meaningless.
- It does not flag a file that shares many short declarations with a
  reference. That is the intended behaviour: those are boilerplate.
- It does not flag a copy that was reformatted line by line, because the
  lines no longer match exactly. A reformat is an edit, and an edit that
  changes every line is no longer a copy in any meaningful sense.
- The gate takes about eighty seconds, because it streams thirty-six
  thousand reference files. It belongs to the full gate rather than to the
  fast one.
- The deviation from the plan's draft threshold is recorded here, and the
  plan carries the same note.
