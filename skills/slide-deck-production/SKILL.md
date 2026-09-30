---
name: slide-deck-production
description: Build and edit slide decks with structural and visual verification.
version: 1.0.0
---

# Slide Deck Production

Produces .pptx deliverables whose structure survives a machine check and
whose rendered pages get looked at before the user does.

## When to Use

Use this skill for any deck deliverable: briefings, training, board-material,
or slides to accompany a spoken story.

## Prerequisites

Python with python-pptx (or an equivalent OOXML library) installed; a
rendering path (headless office binary or similar) for the visual pass.

## How to Run

1. Sketch slides (one idea per slide, title + supporting evidence).
2. Compose in code, keeping chart data where the chart can read it.
3. Run the structural inspector, then render pages and look at some.
4. Deliver as a channel attachment.

## Quick Reference

- A chart's embedded workbook holds the data; the chart renders from it.
- Rounding text runs is state-preserving; rewriting a paragraph wipes style.
- Animations and SmartArt do not survive a personal rebuild — re-create or
  avoid them.

## Procedure

1. **Outline first.** One line per slide: title, one-sentence takeaway,
   intended visual (text, table, chart, picture). Done when: the outline
   covers the brief's points with no leftover requirement.
2. **Compose with run-level discipline.** Text edits target runs; new
   text follows the theme inheritance instead of hard-setting fonts that
   break hitArea consistency; tables and charts are created against declared
   data, not empty placeholders. Done when: every slide in the deck matches
   the outline and every chart has its data grounded in an embedded source,
   not a detatched external reference.
3. **Structural check.** Run the deck inspector for slide/text/chart/image
   counts. Done when: assertions over slides, shapes, and pictures pass.
4. **Visual check.** Render all pages (or a sample for large decks), then
   actually look at every rendered page; a blank page returned by the renderer
   means the renderer failed — record that and stop visual QA instead of
   retrying identical renders. Done when: rendered pages look legible, and
   non-overlapping text/shapes are confirmed visually, not assumed.
5. **Deliver.** Attach the file. Done when: the file travels as an
   attachment with a one-line description.

## Pitfalls

- Rebuilding a slide from scratch iteratively loses embedded chart workbooks
  and stylized text; edit in place until the deck stabilizes.
- A renderer that silently returns white pages trains the agent to claim a
  visual check that never happened.
- Font metrics differ between the authoring process and the render host;
  a text box that visually fits in one may overflow in the other.

## Verification

- [ ] `scripts/deck_inspect.py` exits 0 with the intended assertions.
- [ ] Every rendered page was visually inspected on this run (or documented
  why not — renderer failure with a non-visual fallback).
- [ ] The file travels as an attachment.
