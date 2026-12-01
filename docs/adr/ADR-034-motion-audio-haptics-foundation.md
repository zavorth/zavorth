# ADR-034: Motion v2 Physics Engine, WebAudio Synthesis, and Haptic Dispatch Foundation

- Status: accepted
- Date: 2026-11-17
- Context: F0 Primitives & Foundations (`feature/port-legacy`)
- Amends: ADR-018, ADR-020

## Context

The legacy desktop client (`apps/zavorth-desktop-legacy`) contained multiple disparate animation routines, ad-hoc `requestAnimationFrame` loops, and hardcoded motion easing curves. While these gave the legacy client its signature tactile "feel", the implementation was tightly coupled to legacy component trees, prone to frame-rate variance, and lacked architectural determinism.

Furthermore, auditory cues and tactile haptic feedback were scattered across disparate stores and helper functions without unified contracts or accessibility guarantees.

To establish Motion v2 as a first-class foundation in `@zavorth/ui`, three core subsystems are unified into a decoupled, framework-agnostic mathematical core:

1. **Deterministic Physics Simulation (RK4 Spring & TrackedScalar)**:
   - Numerical integration of the damped harmonic oscillator equation:
     $$\ddot{x} = \omega_0^2 (x_{\text{target}} - x) - 2 \zeta \omega_0 \dot{x}$$
     where $\omega_0 = 2\pi / \text{responseSeconds}$ and $\zeta = \text{dampingRatio}$.
   - Fourth-order Runge-Kutta (RK4) provides robust stability across varying time steps ($\Delta t$) without numerical divergence or explosion typical of Euler integration.
   - The simulation core contains zero wall-clock dependencies (`performance.now()`), zero pseudo-randomness, and zero internal `requestAnimationFrame` hooks, enabling pure synchronous testing, replayability, and host-driven scheduling.
   - `TrackedScalar` coordinates the three motion states: `spring`, `bezier`, and `idle`, providing clean settling and interruption handling (`snapTo`).

2. **Analytical Motion Curves**:
   - Standardised cubic and polynomial curves (`easeOutCubic`, `easeInOutCubic`, `backOut`, `linear`, `easeInCubic`, `quinticSmootherstep`, `dampedDecay`).
   - A deterministic binary bisection solver for arbitrary cubic-bezier formulations (`createCubicBezierSolver`), preconfigured for smooth accordion expanding and collapsing (`SmoothCollapseCurve`).

3. **Synthesized WebAudio and Sensory Haptic Dispatch**:
   - Synthesized audio cues generated via the standard Web Audio API without bundled static `.mp3` or `.wav` media files, eliminating binary bloat and network requests.
   - In accordance with sovereign accessibility and ADR-004 guidelines, WebAudio synthesis is strictly **muted by default** (`isAudioMuted() === true`), initialised lazily upon first unmuted playback attempt.
   - Haptic dispatch uses a typed semantic intent registry with injected channel architecture (`registerHapticChannel`), default **enabled** (`isHapticsMuted() === false`), with built-in rate-limiting and debouncing.

## Alternatives Considered

1. **Adopting heavy third-party animation libraries (e.g. Framer Motion, Popmotion)**:
   - *Rejected*: Violates core clean-code standards regarding zero vendor lock-in and minimal bundle size. External dependencies introduce unpredictable runtime lifecycles and react-specific couplings inside what must remain a pure, universally portable design system.
2. **Relying solely on CSS transitions**:
   - *Rejected*: Pure CSS transitions cannot support interruptible multi-phase physical momentum, velocity transfer, or continuous gesture-following tracking required by interactive surfaces.
3. **Playing recorded audio files (`.mp3`/`.wav`)**:
   - *Rejected*: Binary audio assets add multi-megabyte payloads to application bundles, create asset resolution complexity across deployment hosts, and cannot be dynamically frequency-modulated or detuned in real time. Synthesized oscillators produce crisp, immediate feedback with zero asset I/O.
4. **Enabling audio feedback by default**:
   - *Rejected*: Violates operator sovereignty and browser autoplay policies. Unsolicited audio playback in professional agent workflows is intrusive; sound must be explicitly opted into.

## Decision

1. Author `packages/zavorth-ui/src/motion/curves.ts` with pure analytical easing functions and bisection bezier resolution.
2. Author `packages/zavorth-ui/src/motion/spring.ts` with RK4 `SpringSimulation` and multi-mode `TrackedScalar`.
3. Provide audio synthesis under `packages/zavorth-ui/src/motion/audio/` (lazy singleton context, master gain 0.55, muted by default).
4. Provide semantic haptic dispatch under `packages/zavorth-ui/src/motion/haptics.ts` (injected channel, rate limiting, default on).
5. Enforce zero hardcoded color/duration literals: dynamic token readers resolve from tier 2 and tier 3 `--zv-*` variables.

## Consequences

- Full determinism in UI motion behavior across all platforms and refresh rates (60Hz, 120Hz, 240Hz).
- 100% testable physics integration in Node/jsdom without mocking display sync or requestAnimationFrame timers.
- Total decoupling of sensory cues from component layout logic.
