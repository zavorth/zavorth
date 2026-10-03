---
name: design-system-authoring
description: Comprehensive guidelines and automated procedures for extracting, authoring, and enforcing brand design tokens (colors, typography, spacing, radii) in Zavorth Studio.
---

# Design System Authoring Skill

This skill governs the extraction, authoring, validation, and continuous maintenance of codebase design systems in **Zavorth Studio**.

## 1. Principles

1. **Anti-Homogenization**: Generic AI defaults produce predictable, homogenized interfaces. Every generated prototype must ingest and adhere to the project's explicit design tokens (`tailwind.config`, `globals.css`, or `theme.json`).
2. **Reviewable Tokens**: Extracted tokens must be strictly typed, validated, and reviewable before initiating high-order generation passes.
3. **Token-First Edits**: Styling modifications should bind to CSS custom properties (`--zv-*`) rather than accumulating brittle, inline `!important` declarations.

## 2. Core Token Categories

A complete, production-ready `DesignTokenSet` comprises five primary pillars:

| Category | Primary Keys | Examples |
|---|---|---|
| **Color** | `background`, `surface`, `primary`, `secondary`, `accent`, `text`, `muted`, `border` | `#0f172a`, `#10b981`, `#f8fafc` |
| **Spacing** | `xs`, `sm`, `md`, `lg`, `xl` | `4px`, `8px`, `16px`, `24px`, `32px` |
| **Typography** | `sans`, `mono`, `base`, `heading` | `Inter`, `JetBrains Mono`, `16px`, `32px` |
| **Radius** | `sm`, `md`, `lg`, `full` | `4px`, `8px`, `16px`, `9999px` |
| **Shadow** | `sm`, `md`, `lg` | `0 1px 3px rgba(0,0,0,0.1)` |

## 3. Workflow

1. **Extraction**:
   - Use `zavorth_design_tokens` with action `extract` pointing to the workspace root.
   - Parse `:root` custom properties and Tailwind configuration.
2. **Validation**:
   - Verify that primary accent and background tokens are defined.
   - Ensure color contrast ratios conform to WCAG 2.2 AA (minimum 4.5:1).
3. **Application**:
   - Inject the verified token set into the canvas session's root stylesheet.
