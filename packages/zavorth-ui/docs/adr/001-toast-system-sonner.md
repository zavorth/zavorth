# ADR 001: Toast Notification System — Sonner

## Title
Adopt Sonner as the toast notification library for Zavorth Desktop, wrapped in a provider-agnostic primitive at `@zavorth/ui`.

## Context and Problem
The new Zavorth Desktop (`zavorth-desktop`) currently has no global toast system. Only `DevPreviewPane` has an inline `useState` toast (lines 87-131). The legacy desktop (`zavorth-desktop-legacy`) has a production-ready notification system at `src/store/notifications.ts` with:
- Multiple kinds (error, warning, info, success)
- Actions with callbacks (recovery buttons)
- Auto-dismiss with configurable duration
- Placement strategies (top-center for interruptions, bottom-right for ambient)
- Error summarization with structured recovery actions
- Queue management (capped visual depth)

We need equivalent functionality in the new desktop, connected to the real backend, using the new design system tokens, and fully internationalized.

## Alternatives Considered

### 1. Build Custom Toast System (No External Dependency)
**Pros:** Zero dependencies, full control, matches design system exactly
**Cons:** Significant effort (accessibility, animations, queue, swipe, reduced-motion, RTL), reinvents solved problems, maintenance burden

### 2. Use `react-hot-toast` (Lightweight, ~2KB)
**Pros:** Small, simple API, Promise support
**Cons:** Less accessible (no aria-live polishing), fewer features (no action buttons, no swipe, no promise loading state), less maintained

### 3. Use `notistack` (MUI ecosystem)
**Pros:** Feature-complete, snackbars
**Cons:** Tied to MUI styling, heavier, not actively maintained for React 19

### 4. Use `sonner` (Emil Kowalski) — **SELECTED**
**Pros:**
- Built for React, accessible (aria-live, focus management)
- Promise API (`toast.promise`), loading toasts, action buttons
- Swipe to dismiss (mobile), keyboard dismiss (Escape)
- Dark mode auto, reduced motion respect
- Tiny (~3KB gz), zero dependencies
- MIT license, actively maintained
- API compatible with legacy `notifications.ts` surface

**Cons:** External dependency (mitigated by wrapper)

## Decision
Adopt **Sonner v2** as the toast library, wrapped in a provider-agnostic primitive at `@zavorth/ui/src/primitives/Toast.tsx` that:
1. Exposes the **exact same API** as `legacy/src/store/notifications.ts` (`notify`, `notifyError`, `dismissNotification`, `clearNotifications`)
2. Uses **Zavorth design tokens** for colors, radii, shadows, motion durations
3. Integrates with **@zavorth/ui i18n** for all user-facing strings
4. Mounts a single `<Toaster />` at the app root (`main.tsx`)
5. Allows swapping Sonner for another library by changing only the wrapper

## Consequences

### Positive
- Immediate production-grade toast system with accessibility
- Legacy API compatibility → easy migration of existing call sites
- Design system consistency (tokens, motion, i18n)
- Swappable implementation (wrapper isolates Sonner)

### Negative
- Adds ~3KB gz dependency
- Sonner's internal structure is opaque (but wrapper insulates us)

## Reversal Cost
**Low** — Only the wrapper (`Toast.tsx`) and `Toaster` mount point (`main.tsx`) need changes. Call sites use the stable `@zavorth/ui` API.

## Date and Author
2026-11-12 — Arquiteto (AI Assistant)