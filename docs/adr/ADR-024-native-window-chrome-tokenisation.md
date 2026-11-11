# ADR: The native window chrome is themed by the renderer over IPC

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The desktop hides the system frame. On Windows and Linux the window controls
are then drawn by the operating system as a *Window Controls Overlay*, and on
macOS the traffic lights are drawn by the system.

The overlay is drawn outside the renderer. It cannot read a CSS variable, and
it cannot follow the document theme. Before this decision the main process
hardcoded the overlay colours and the window background, which meant the
native chrome was the one surface of the product that never matched the
design system: a dark-themed window with a light strip at the top.

The renderer is the only side that knows which theme is active, and the main
process is the only side that owns the window. Somebody has to carry the
information from one to the other.

## Alternatives considered

1. **Keep the overlay colours hardcoded in the main process.** Rejected: it
   is the defect. The native chrome would keep a private palette that no
   token governs, and every theme change would leave it behind.
2. **Draw the window controls in the renderer.** Rejected: the window would
   lose the system's own affordances — the snap layouts, the minimise and
   maximise behaviour, the accessibility of the system buttons. Electron draws
   them well, and re-implementing them is a regression.
3. **Read the tokens in the main process.** Rejected: the main process has no
   document, so it has no computed style to read. It would have to parse the
   stylesheets itself, which means a second implementation of the token graph
   in a runtime that does not need it.
4. **The renderer resolves the tokens and pushes the concrete colours to the
   main process over IPC.** Chosen.

## Decision

The renderer resolves the two tokens the overlay needs — the canvas surface
and the muted symbol colour — through the shared token resolver, and sends
the concrete colours to the main process, which calls `setTitleBarOverlay`.

The renderer watches the theme attribute and the operating system's colour
scheme, so the overlay follows a theme the host pins and a theme the host
follows. The main process creates the overlay with a transparent placeholder
colour and replaces it as soon as the renderer answers.

The overlay is enabled on Windows and Linux, where the system frame is
hidden. macOS keeps its traffic lights, which the platform draws when the
title bar is hidden.

## Consequences

- The native chrome and the document are the same theme, in both directions.
- The overlay has to be pushed, so there is a moment where it shows the
  placeholder. The placeholder is transparent, so the strip is empty rather
  than wrong.
- The renderer is now responsible for a piece of native state. The push is
  idempotent and the main process ignores it when the platform has no
  overlay, so a failure on one platform cannot break another.
- `setTitleBarOverlay` is Windows and Linux only. The main process checks the
  platform before calling it, which is why the decision lives in one shared
  contract instead of in two call sites.
- The window background colour was dropped: the window is created with
  `show: false` and revealed on `ready-to-show`, so it never paints a frame
  in the wrong colour.
- A known limitation stands: the renderer declares no `-webkit-app-region:
  drag`, so the window cannot be dragged by the mouse on Windows and Linux.
  It is reported rather than hidden.
