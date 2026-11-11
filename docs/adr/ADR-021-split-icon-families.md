# ADR: Two icon families, split by role, behind one registry

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The desktop used hand-rolled inline SVGs, emoji as icons and a Tabler
package, all at once. The plan asks for one icon system, with Tabler for the
chrome of the product and Codicon for the working surface.

The split is not aesthetic. The chrome of a product — navigation, actions,
state — is read by everyone, and it has to look like one family: one stroke
weight, one silhouette, one optical size. The working surface — files,
branches, terminals, symbols, status — is read by an operator who already
spends the day in an editor, and that vocabulary already exists in the
editor's font.

Using Tabler for both would make the editor look like marketing. Using
Codicon for both would make the marketing look like a tool.

## Alternatives considered

1. **One family everywhere (Tabler).** Rejected: the editor vocabulary would
   lose its familiarity, and the file-type and status marks would stop
   matching what the operator sees in their own editor.
2. **One family everywhere (Codicon).** Rejected: a font cannot carry the
   product chrome, and the chrome is the part everyone sees.
3. **Two families, chosen by the caller.** Rejected: the caller would have to
   know the rule, and a wrong choice would be invisible. The family has to be
   decided by the registry, not by the call site.
4. **Two families, chosen by the registry.** Chosen.

## Decision

The registry is closed. Every icon has a qualified name that carries its
family: `chrome.arrow-left` for product chrome, `editor.symbol-method` for
the working surface. The family prefix is part of the name, so the compiler
rejects a name that does not exist.

The chrome family is drawn as an SVG; the editor family is a glyph from the
Codicon font. The `Icon` component decides the technique from the name, so a
caller never chooses how a glyph is drawn.

Emoji are not icons. The integrity gate counts them, because an emoji in an
icon slot is the same defect as a hand-rolled SVG: two surfaces that mean the
same thing draw it differently.

## Consequences

- A caller cannot reach for an icon that is not declared. Adding one is an
  explicit edit to the registry.
- The stroke weight and the optical size of the chrome family are uniform,
  because the family draws them.
- The editor family needs a font, so the package carries the font and the
  metrics that keep a 14px glyph from reserving the 16px line box.
- The qualified name is more verbose than a bare import. That verbosity is
  the point: the family is visible at every call site.
- An emoji that reached a slot has to be replaced with a real icon, which is
  occasionally more work than keeping the emoji.
