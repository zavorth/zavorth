# ADR-049: Native React rendering for Prism macro-templates

- **Status:** Accepted
- **Date:** 2026-12-02
- **Author:** Zavorth engineering
- **Supersedes:** the template-compilation fallback in `DesktopPrismWidgetHost`

## Context

The desktop surface had two independent renderers for the same Prism
macro-templates:

1. `NativePrismWidget`, a React renderer used for twelve templates.
2. `compileWidgetContent` inside `DesktopPrismWidgetHost`, which rebuilt every
   template as an HTML document with inline JavaScript and rendered it in a
   sandboxed iframe.

The second renderer duplicated the first and drifted from it. It contained
fixed English copy (`Search N records...`, `Correct!`, `Inspected waypoint`,
`Active Telemetry`), invented data (a five-point chart series, two New York
markers, a queue-throughput formula, a torus mesh), and default answers
(`options[0]` as the correct quiz option). It also fabricated a slider when a
form arrived without fields. Operators saw values that no model produced and
could not tell the difference between a real report and a decorative one.

The native renderer had the same class of defect in smaller form: hardcoded
intent sentences, a fake chart series, `options[0]` as a quiz answer key,
`lat/lng` zero for markers without coordinates, and a default form field.

This violates the product contract: PrismUI is an agnostic surface. The model
owns the data and the wording; the host owns layout, interaction, safety and
localization. A host that invents data is not a renderer, it is a second
author.

## Decision

### 1. One canonical renderer per macro-template

`NativePrismWidget` is the only renderer for the templates the desktop
understands. It routes to one focused React component per template under
`presentation/zones/workspace/prism/native/`, and to `PrismBlockRenderer` for
the `ui-tree` family (`ui-tree`, `simulator`, `slider`). Each renderer reads
only `widget.report` and `widget.state`; it never supplies domain data.

### 2. The iframe is only for model-authored code

`DesktopPrismWidgetHost` is reduced to a sandbox shell for `widget.widgetCode`.
It no longer knows template names and no longer compiles template reports into
HTML. A widget without custom code and without a native template renders an
explicit, localized "unsupported specification" state instead of a decorative
fallback.

### 3. Reports are parsed once at the boundary

Pure parsers under `core/prism/specs/` validate every external report field and
return typed values. Invalid entries are dropped, never repaired with invented
values:

- A chart without a finite series has no points and renders an empty state.
- A quiz question without an answer key is not scored; answers are still sent.
- A map marker without finite latitude and longitude is ignored.
- A table derives columns from row keys only when the model omitted columns.
- A form without fields renders an empty state.

### 4. Simulator and slider reuse the block contract

The model already has `ui-tree`, a declarative block tree with sliders, metrics,
formulas, radio groups and intent buttons. `simulator` and `slider` are routed
through the same renderer when the report carries `blocks`. The host never
ships a throughput, latency or memory formula of its own.

### 5. i18n at the renderer boundary

Every operator-facing sentence in the Prism surface comes from the catalogue
(`prism.widget.*`). Data that already arrives localized from the model (titles,
option labels, row labels, milestones) is used verbatim. Intent prompts sent
back to the model are localized templates with the model's data interpolated.

### 6. Export follows the renderer

Standalone HTML and PNG export require a real DOM document. They are offered
only for widgets that carry `widgetCode`. Native widgets keep state JSON,
snapshot JSON, open-in-studio, pin and reset. The card does not advertise an
export it cannot produce.

## Alternatives considered

### Keep the iframe template compiler and localize it

Rejected. It preserves two implementations of every template and keeps the
mocks. Translating fixed strings would hide the deeper defect: the host still
invents data.

### Let the model generate HTML for every widget

Rejected as the default. It is flexible, but it moves layout and accessibility
into free-form code on every turn, increases token cost, and makes the desktop
unable to guarantee keyboard behavior. `widgetCode` remains available for
genuinely custom surfaces.

### Server-side template expansion into HTML

Rejected for the desktop. The runtime already expands templates for channels
that cannot run React, but the desktop can render React natively. Sending HTML
to a React surface would discard typed state, native focus management and the
existing style system.

### Remove `simulator` and `slider` from the contract

Rejected. The templates are useful when the model provides the model of the
system. Routing them through `ui-tree` keeps the capability without letting the
host author the model.

## Consequences

### Positive

- One renderer per template; a fix lands once.
- No invented series, markers, answers or formulas.
- Every Prism string is translatable and covered by the i18n gate.
- Empty and unsupported states are explicit and diagnosable.
- The desktop no longer ships roughly 1,200 lines of HTML template strings.

### Negative

- Native widgets cannot be exported as standalone HTML or PNG. This is a real
  capability loss, accepted because the previous export rendered mock content.
- A model that sends an incomplete report gets an empty or unsupported state.
  The state names the missing data so the model can correct itself.
- `simulator` requires `ui-tree` blocks; legacy reports with only
  `formulaDescription` are not rendered.

### Cost of reversal

Low to medium. The native renderers live behind `PrismWidgetSurface`, so a
future renderer (WebGL, canvas, server-side) can replace them without touching
the card, the store or the gateway. Restoring the iframe template compiler
would mean reintroducing the duplicated HTML implementations, which is
deliberately not kept as dead code.

## Challenge questions

1. **What problem does this solve?** The surface showed data no model produced
   and copy no locale could translate. The fix makes the model the only author
   of data and the catalogue the only author of copy.
2. **Is there a simpler solution?** Translating the iframe strings would be
   smaller, but it would preserve duplicate renderers and invented data. The
   simpler correct solution is one renderer and honest empty states.
3. **Is the complexity premature?** No. The duplication already exists and has
   already drifted; splitting renderers reduces total code.
4. **Simplest case:** one widget with one valid report and one locale.
5. **Expected case:** a chat turn with several widgets, mixed templates, and a
   non-English locale.
6. **Extreme case:** a report with thousands of rows or markers. Parsers are
   linear; the table paginates; charts cap their point count at parse time.
7. **10x/100x load:** the renderer is client-side and bounded by the existing
   512 KB widget payload limit. A report that exceeds it is rejected at the
   gateway, not rendered slowly.
8. **Provider unavailable:** rendering is local and does not depend on a
   provider. Only the next model turn is unavailable; the widget stays usable.
9. **Malformed, empty, huge or hostile input:** parsers reject malformed
   entries, empty reports render empty states, payload size is bounded, and
   custom code remains sandboxed without same-origin access.
10. **Concurrent writers:** widget state is a single Nanostores atom; updates
    merge synchronously. The renderer never writes report data.
11. **Concrete dependencies:** React and the desktop design tokens. Parsers are
    framework-free.
12. **Interfaces for replacement:** `PrismWidgetSurface` (routing),
    `DesktopWidgetSpec` (data), `useTranslator` (copy), and the pure parsers.
13. **If React is replaced:** renderers are isolated under `native/`; the
    parsers and contracts stay. Reversal cost is the renderer layer only.
14. **Single point of failure:** no new one. The widget store already is the
    single state authority; a failed renderer does not affect other widgets.
15. **What the operator sees:** a widget, an empty state, or an explicit
    unsupported state with the template name.
16. **Configuration:** none. The model supplies the report; the operator does
    not configure templates.
17. **Non-technical operator:** they see either data or a plain explanation.
    They are never asked to understand a template id.
18. **Real limits:** native rendering is desktop-only; custom HTML remains
    sandboxed; no server-side rendering of native widgets.
19. **Omitted limitation:** native widgets lose HTML/PNG export. This ADR states
    it explicitly.
20. **Maintenance at 6/12/24 months:** one renderer per template and one parser
    per report shape. Adding a template means adding one renderer and one
    parser, not editing a second HTML implementation.
