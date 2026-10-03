---
name: ui-review
description: Heuristics, accessibility auditing checklists, and visual review criteria for evaluating UI prototypes in Zavorth Studio.
---

# UI Review & Quality Governance Skill

This skill defines the verification gates, accessibility constraints, and visual review procedures for interfaces designed in **Zavorth Studio**.

## 1. Non-Negotiable Verification Criteria

Every generated or modified UI artifact must satisfy three primary quality gates:

1. **Accessibility (WCAG 2.2 AA / AAA)**:
   - Text contrast must exceed `4.5:1` against effective background for normal text, and `3:1` for large text ($\ge 18\text{pt}$).
   - All interactive controls (`<button>`, `<a>`, `<input>`) must maintain a minimum bounding box of `44x44px` on mobile/touch viewports.
   - All images must declare descriptive `alt` text or explicit `alt=""` for decorative illustrations.
   - Heading levels must be monotonic (`<h1>` $\to$ `<h2>` $\to$ `<h3>`) without skipped ranks.

2. **Visual Hierarchy & Rhythm**:
   - Spacing scales must follow standard harmonic progressions (`4px`, `8px`, `16px`, `24px`, `32px`).
   - Clear focal points: one primary call-to-action per viewport section.
   - Interactive elements must declare distinguishable focus outlines or focus-ring states.

3. **Egress & Safety Invariants**:
   - External network calls must be locked or explicit.
   - Embedded forms must not leak credentials.

## 2. Review Tools

- Execute `zavorth_design_critique` with action `audit` for instant mathematical verification (0 tokens).
- Use action `critique_visual` to route rendered viewports through `ZavorthVisionControlPlaneService` for untrusted evidence analysis.
- Use action `auto_fix` to apply deterministic repair passes automatically.
