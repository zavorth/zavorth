# Zavorth Pet Sprite-Sheet & Preview Contract

This contract governs all animated desktop companion sprite sheets rendered by Zavorth's Pet Overlay (`apps/zavorth-desktop/src/app/pet-overlay/PetSprite.tsx`).

## 1. Exact Sprite-Sheet Geometry

- **Format**: Transparent PNG or WebP, maximum `20 MiB`.
- **Cell Size**: `192x208` pixels per frame, arranged in `8` columns from left to right starting at column `0`.
- **Supported Layouts**:
  - **v1**: `1536x1872` (`8` columns x `9` rows) — `57` required frames, `15` fully transparent unused cells.
  - **v2 (preferred for new pets)**: `1536x2288` (`8` columns x `11` rows) — `73` required frames, `15` fully transparent unused cells.

All unused cells must be 100% transparent (`alpha = 0`, zero stray RGB fringe).

## 2. Visual Grounding & Style Rules

- **Whole-Body Silhouette**: Every frame must depict the full companion compactly centered inside `192x208` with safe transparent padding so it floats naturally on the desktop.
- **Forbidden Artifacts**: No square card frames, opaque background boxes, borders, center crosshairs, frame numbers, text, speech bubbles, ground shadows, speed lines, dust clouds, or detached floating stars/icons.
- **Style Agnosticism**: Support `default` (Zavorth clean minimal companion aesthetic inferred from the concept), `pixel`, `3d-toy`, `plush`, `clay`, `minimal`, `flat-vector`, `painterly`, and `watercolor` — as long as facial expression and silhouette stay crisp at normal desktop pet scale.

## 3. State Semantics

- `idle` (6 frames): Gentle breathing, blink, or subtle bob. Calm and alive without waving or walking.
- `running-right` / `running-left` (8 frames each): Clear directional travel facing the named screen direction with alternating limb cadence.
- `waving` (4 frames): Greeting through an attached limb/appendage only.
- `jumping` (5 frames): Visible vertical lift above the resting baseline and smooth return to the exact same baseline.
- `failed` (8 frames): Clear setback reaction; any visual cue (e.g., puff/tear) must stay physically attached to the sprite.
- `waiting` (6 frames): Expectant posture signaling the operator's input or approval is needed.
- `running` (6 frames): Active cognitive work (focusing, scanning, typing, crafting) — not literal foot-running.
- `review` (6 frames): Lean/head-tilt inspection of finished output without inventing unrelated props.

## 4. Sixteen Look Directions (v2 Rows 9–10)

Viewer/screen coordinates in exact clockwise order:

- **Row 9**: `000` (up), `022.5`, `045`, `067.5`, `090` (screen-right), `112.5`, `135`, `157.5`
- **Row 10**: `180` (down), `202.5`, `225`, `247.5`, `270` (screen-left), `292.5`, `315`, `337.5`

Validate the four cardinal anchors (`000`, `090`, `180`, `270`) first. Eyes, head, and upper body should turn/tilt naturally according to the character's physical construction without whole-sprite rotation, scale popping, or baseline drift.

## 5. Incremental Assembly & Motion Preview

1. Generate the canonical base first; attach it to every subsequent row generation job.
2. Extract connected poses with one shared scale and ground baseline (preserving airborne displacement in `jumping`).
3. Apply single-pass chroma removal and edge-local spill suppression; clear hidden RGB under transparent pixels.
4. Preview looping motion (contact sheet + per-state loops + idle-to-jump-to-idle + 16-direction gaze sweep) before persisting or activating the companion.
