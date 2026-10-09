---
name: zavorth-studio
description: End-to-end living UI/UX design studio for generating, inspecting, editing, and auditing production-grade web prototypes, mobile screens, landing pages, and component design systems.
---

# Zavorth Studio Skill

Zavorth Studio is the visual prototyping and design engineering environment for Zavorth. It turns natural language design briefs into living, responsive, production-ready frontend prototypes with zero vendor lock-in, strict WCAG 2.2 compliance, and zero-token direct DOM editing.

## 1. Activation Triggers & Intent Signals

Activate this skill whenever the user or system requests:
- Designing or prototyping web applications, landing pages, dashboards, or mobile app interfaces.
- Generating interactive HTML/Tailwind/React UI mockups or component layouts.
- Auditing visual interfaces for accessibility (WCAG 2.2 AA/AAA) or responsive hierarchy.
- Direct WYSIWYG text or styling tweaks on generated frontend artifacts.
- Extracting or harmonizing design tokens (colors, typography, radii, spacing) across project files.
- Live split-screen visual preview inside the Desktop or Web Dashboard sidebars.

## 2. Toolset Orchestration (`zavorth_design_*`)

Zavorth Studio provides an integrated suite of purpose-built design tools:

### `zavorth_design_generate` (Primary Prototyping Engine)
- **Role**: Synthesizes full responsive HTML/Tailwind or React component prototypes from natural language briefs.
- **Parameters**:
  - `prompt`: Comprehensive visual brief specifying layout, color schemes, typography, key actions, and state transitions.
  - `session_id` (optional): Connects to an existing canvas session for iterative refinement.
  - `title` (optional): Human-readable name for the design screen.
  - `design_mode`: `'draft'` (initial exploration), `'review'` (inspection and critique), or `'publish'` (production-ready).
  - `framework`: `'html-tailwind'` (default), `'react'`, or `'svg'`.
- **Best Practices**:
  - Produce clean, semantic markup (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`).
  - Use responsive utility classes (`sm:`, `md:`, `lg:`) and accessible minimum tap targets ($\ge 44\times 44\text{px}$).
  - Embed unique `data-zv-id` attributes on major interactive containers to enable anchored pins and direct edits.

### `zavorth_design_tweak` (CSS & Variable Customization)
- **Role**: Adjusts specific CSS variables, theme parameters, spacing scales, or color tokens in real-time without costly full-document regeneration.
- **When to Use**: Minor visual refinements, font size adjustments, theme shifts (dark/light mode), padding tightening.

### `zavorth_design_direct_edit` (Zero-Token Surgical DOM Mutation)
- **Role**: Replaces text content, attributes, or inner markup on targeted elements using deterministic DOM/AST manipulation.
- **Cost**: **$0.00 / Zero LLM Tokens**.
- **When to Use**: Double-click text edits, headline corrections, button label changes, or surgical attribute updates.

### `zavorth_design_comment` (Anchored Pin Feedback)
- **Role**: Attaches threaded review comments to specific element IDs or coordinate coordinates within the canvas.
- **When to Use**: Collaborative feedback, user review notes, and requested visual adjustments.

### `zavorth_design_critique` (Automated Accessibility & Quality Gates)
- **Role**: Runs mathematical and perceptual audits against the rendered prototype.
- **Capabilities**:
  - WCAG 2.2 AA contrast ratio verification ($\ge 4.5:1$ text, $\ge 3:1$ large text).
  - Touch target bounding box audit ($\ge 44\times 44\text{px}$).
  - Heading hierarchy monotonicity (`<h1>` $\to$ `<h2>` $\to$ `<h3>` without gaps).
  - Deterministic zero-token auto-fixing of accessibility defects via `action: 'auto_fix'`.

### `zavorth_design_tokens` (Design System Token Synchronization)
- **Role**: Scans and parses workspace tokens (`globals.css`, `tailwind.config.js`, `theme.json`) to guarantee brand consistency.
- **When to Use**: Before generating new screens in an existing project to inherit established palette and typography.

### `zavorth_design_preview` & `zavorth_design_share`
- **Role**: Dispatches multi-viewport snapshots (iPhone 17 Pro, iPad Air, 1440p Desktop) and generates cryptographically signed ephemeral preview links.

## 3. Workflow Lifecycle

```mermaid
flowchart TD
    A[Natural Brief / Intent] --> B[zavorth_design_generate]
    B --> C[Active Canvas Session]
    C --> D{User Action}
    D -->|Text / Label Change| E[zavorth_design_direct_edit: Zero Tokens]
    D -->|Token / Color Tweak| F[zavorth_design_tweak]
    D -->|Collaborative Note| G[zavorth_design_comment]
    D -->|A11y Audit / Fix| H[zavorth_design_critique]
    H -->|Auto-Fix Defect| C
    E --> C
    F --> C
```

## 4. Architectural Rules

1. **Anti-Homogenization**: Do not rely on generic, bland AI templates. Structure components with distinct identity, purposeful hierarchy, and verified token bindings.
2. **Deterministic Edits First**: When modifying labels, copy, or styling parameters of an existing screen, always prefer `zavorth_design_direct_edit` or `zavorth_design_tweak` over regenerating the entire document.
3. **Accessibility by Default**: Every prototype generated must satisfy WCAG 2.2 AA standards out-of-the-box.
