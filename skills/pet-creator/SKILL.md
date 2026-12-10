---
name: pet-creator
description: "Create, repair, validate, preview, or activate an animated desktop companion sprite sheet for Zavorth's Pet Overlay (PetSprite.tsx) from a character idea, visual style, or reference image. Supports v1 (9-row) and v2 (11-row with 16 clockwise look directions) transparent PNG/WebP sprite sheets in 192x208 cells using any connected image-generation provider."
---

# Zavorth Pet Creator

Create a consistent, readable, transparent-background animated desktop companion for Zavorth's Pet Overlay (`apps/zavorth-desktop/src/app/pet-overlay/PetSprite.tsx`), show its motion before activation, and register it only after the final sprite sheet passes structural and visual validation.

New and replacement companions target the **v2 sprite-sheet contract** (`1536x2288`, 8 columns x 11 rows of `192x208` cells: 9 standard animation states + 16 clockwise look directions). Existing **v1 sheets** (`1536x1872`, 8 columns x 9 rows) remain valid for inspection, preview, and upgrade.

Read and follow [references/sprite-sheet-contract.md](references/sprite-sheet-contract.md) before generating, repairing, or validating companion artwork.

## Core Principles (Provider-Agnostic & Pet-Safe)

- **100% Provider-Agnostic**: Always route visual generation through the user's active image-generation provider or Zavorth's unified media gateway (`/api/v2/media/generate`). Never hardcode a single vendor or model.
- **Transparent Whole-Body Silhouette**: A desktop companion floats directly over the user's screen and taskbar. Never generate a square icon card, framed badge, dark rectangle backdrop, text label, or UI chrome around the pet.
- **No Fabricated Placeholders**: If no image-generation provider is connected or generation fails, stop cleanly and report the blocker rather than inventing a geometric fallback or saving broken frames.
- **Respect `Default (Zavorth)` Style**: When the user chooses the default style (or leaves style unspecified), infer the cleanest aesthetic from the user's concept harmonized with Zavorth's clean minimal companion silhouette, crisp readability at desktop pet scale (`~64px–96px` rendered height), and clean alpha edges.

## Four-Step Hatching Checklist

Keep the user informed through four clear milestones:

1. **Preparing `<Pet>`**: Capture character idea, name, style (`default`, `pixel`, `3d-toy`, `plush`, `clay`, `minimal`, `watercolor`, etc.), and any reference images.
2. **Imagining `<Pet>`'s Canonical Base**: Generate a single canonical whole-body base pose first. This is the only prompt-only visual job. Verify silhouette, face readability, proportions, and clean removable/transparent background before continuing.
3. **Animating `<Pet>`'s Poses & Gaze**: Ground every animation strip and look-direction strip in the canonical base. Never ask an image model to generate the entire 11-row atlas in one shot; generate coherent state strips and assemble exact `192x208` geometry deterministically.
4. **Hatching & Validating `<Pet>`**: Remove background / suppress chroma edge spill, normalize shared scale and ground baseline across all frames (preserving airborne lift in `jumping`), validate exact PNG/WebP dimensions and non-empty cells, show motion previews, and activate only after approval.

## Animation States & Gaze Rows (Exact `PetSprite.tsx` Order)

| Row | State | Frames | Required Semantics |
| --- | --- | ---: | --- |
| 0 | `idle` | 6 | Calm, visibly alive breathing/blink/sway loop |
| 1 | `running-right` | 8 | Directional travel facing screen-right with alternating gait |
| 2 | `running-left` | 8 | Directional travel facing screen-left (mirror `running-right` frames in place only if asymmetric props/markings remain accurate) |
| 3 | `waving` | 4 | Friendly greeting via attached paw/hand/wing/appendage (no floating arcs) |
| 4 | `jumping` | 5 | Natural upward lift off baseline and clean return to baseline |
| 5 | `failed` | 8 | Readable failure/dizzy reaction without detached symbols or red X |
| 6 | `waiting` | 6 | Expectant pose asking for approval, help, or input |
| 7 | `running` | 6 | Active thinking, coding, scanning, or focused work (not literal foot-running) |
| 8 | `review` | 6 | Inspecting or checking completed work via head tilt/lean/eyes (no unprompted props) |
| 9 | `look-0` (v2) | 8 | Clockwise gaze `000` (up) through `157.5` in `22.5°` steps |
| 10 | `look-1` (v2) | 8 | Clockwise gaze `180` (down) through `337.5` in `22.5°` steps |

## Quality Gates Before Activation

Before persisting or equipping a companion in Zavorth Pet Dex:
1. Transparent PNG or WebP (`<= 20 MiB`), exact grid `1536x1872` (v1) or `1536x2288` (v2), `192x208` cells.
2. Every required cell populated (`57` for v1, `73` for v2); all `15` unused cells 100% transparent.
3. Zero neighboring-cell pixel bleed, zero opaque backdrop panels, zero detached floating icons/text/shadows.
4. Shared scale and consistent ground baseline across rows, with real vertical lift preserved during `jumping`.
5. For v2 gaze rows, verify the 4 cardinal directions (`000` up, `090` screen-right, `180` down, `270` screen-left) are unmistakable at normal pet size before approving the full 16-direction sweep.
