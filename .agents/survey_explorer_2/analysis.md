# Test Infrastructure & Tooling Survey Report

**Agent**: `survey_explorer_2` (Test Infrastructure & Tooling Explorer)  
**Date**: 2026-09-02  
**Target Repository**: `c:/DEV WORKSPACE/Projetos/Zavorth`  
**Focus**: Jest configuration, TypeScript settings, DOM/Node test patterns, mock requirements, and readiness for `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`.

---

## 1. Executive Summary

This report details the testing and compilation environment for the Zavorth repository, with specific guidance for authoring and executing `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` to verify the modern Codex/OpenClaw-grade UI components for the Zavorth Web Dashboard.

Key takeaways:
- **Jest Environment**: Runs in `node` test environment by default (`testEnvironment: 'node'`) using `ts-jest` with JSX support (`jsx: 'react-jsx'`).
- **Test Matching**: `jest.config.js` specifies `testMatch: ['**/*.test.ts']`. Test files **must** have the `.test.ts` extension.
- **Rendering Pattern**: The standard, established pattern for UI tests in `tests/ai-gateway/` (e.g. `ZavorthControlComponents.test.ts`) is `renderToStaticMarkup` from `react-dom/server` paired with `React.createElement(...)`. This executes in <1.5s in pure Node with 100% determinism.
- **DOM Dependencies**: Browser-only APIs (`navigator.clipboard`, `ResizeObserver`, `window.scrollTo`, `localStorage`) must have safe runtime guards (`typeof window !== 'undefined'`, `navigator?.clipboard`) in components to allow seamless SSR/Node evaluation.
- **Type Checking & Clean Code**: Zero `any` policy, 100% English-first codebase, zero dead code, and strict prop typing.

---

## 2. Jest & TypeScript Configuration Analysis

### 2.1 Jest Configuration (`jest.config.js`)
- **Preset**: `ts-jest`
- **Test Environment**: `node`
- **Roots**: `['<rootDir>/tests']`
- **Test Match**: `['**/*.test.ts']` *(Note: `.test.tsx` files are excluded by this matcher unless explicitly specified in CLI)*
- **Transform**:
  ```javascript
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        diagnostics: false,
        tsconfig: {
          jsx: 'react-jsx',
        },
      },
    ],
  }
  ```
- **Module Name Mappings**:
  - `'^@/shared/(.*)$'`: `<rootDir>/src/ai-gateway/shared/$1`
  - `'^@/lib/(.*)$'`: `<rootDir>/src/ai-gateway/lib/$1`
  - `'^@/domain/(.*)$'`: `<rootDir>/src/ai-gateway/domain/$1`
  - `'^@/types/(.*)$'`: `<rootDir>/src/ai-gateway/types/$1`
  - `'^@/(.*)$'`: `<rootDir>/src/ai-gateway/$1`
  - `'^@zavorth/(.*)$'`: `<rootDir>/src/$1`
  - `'^react$'`: `<rootDir>/node_modules/react`
  - `'^react-dom$'`: `<rootDir>/node_modules/react-dom`
  - `'^react-dom/client$'`: `<rootDir>/node_modules/react-dom/client`

### 2.2 TypeScript Configuration Hierarchy
- **`tsconfig.json` (Root)**:
  - `target`: `ES2022`, `module`: `NodeNext`, `moduleResolution`: `NodeNext`, `strict`: `true`.
  - `include`: `["src/**/*"]`
  - `exclude`: Excludes `src/ai-gateway`, `src/domain/surface/presentation/web-app`, `src/zavorth-control`, `node_modules`, `dist`.
- **`src/ai-gateway/tsconfig.json`**:
  - `target`: `ES2017`, `module`: `esnext`, `moduleResolution`: `bundler`, `jsx`: `react-jsx`.
  - `paths`: `@/*` -> `./*`, `@ZavorthGateway/open-sse/*` -> `./open-sse/*`.
  - `include`: `["next-env.d.ts", ".next/types/**/*.ts", "**/*.mts", "**/*.ts", "**/*.tsx"]`.
- **`apps/zavorth-control-vite-shell/tsconfig.json`**:
  - `target`: `ES2022`, `module`: `ESNext`, `moduleResolution`: `Bundler`, `jsx`: `react-jsx`, `strict`: `true`.
- **`tsconfig.qa.json`**:
  - `target`: `ES2022`, `module`: `NodeNext`, `moduleResolution`: `NodeNext`, `strict`: `true`.

### 2.3 Package.json Test & Validation Scripts
- `npm test`: Runs `node scripts/run-jest-ci-groups.mjs`
- `npm run test:quick`: `node --experimental-vm-modules node_modules/jest/bin/jest.js --maxWorkers=50% --passWithNoTests --bail=1`
- `npm run ai-gateway:check`: `node scripts/check-surface-syntax.mjs --target=ai-gateway`
- `npm run zavorth-control:check`: `node scripts/check-surface-syntax.mjs --target=zavorth-control`
- `npm run surfaces:check`: `node scripts/check-surface-syntax.mjs`
- `npm run runtime:check`: `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`

---

## 3. Existing Test Patterns & DOM Testing Practices

### 3.1 Established AI-Gateway UI Test Pattern
Inspection of `tests/ai-gateway/ZavorthControlComponents.test.ts` reveals the official pattern:
1. **Server-Side Markup Rendering**:
   ```typescript
   import React from 'react';
   import { renderToStaticMarkup } from 'react-dom/server';
   import { ZavorthControlChatComposer } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.js';

   const html = renderToStaticMarkup(
     React.createElement(ZavorthControlChatComposer, {
       draft: 'Decompose repository tasks',
       mode: 'goal',
       selectedModel: 'gpt-5',
       reasoningLevel: 'deep',
     })
   );
   expect(html).toContain('Decompose repository tasks');
   ```
2. **Advantages**:
   - Zero browser environment startup overhead (~1.3s total suite execution).
   - Validates complete component structure, ARIA accessibility attributes, CSS class names, HTML nesting, and data attributes.
   - Operates flawlessly in Node without polyfill leaks or unhandled DOM errors.

### 3.2 JSDOM & React Testing Library Status
- `jsdom` (v29.1.1) is installed in `node_modules` and available via `import { JSDOM } from 'jsdom'`.
- `jest-environment-jsdom` is **not** installed in root devDependencies.
- `@testing-library/react` is present in local sub-packages but not root.
- Therefore, component structure and markup verification should leverage `renderToStaticMarkup` + `React.createElement`, while behavioral and interactive logic is validated via callback triggers, handler mocks (`jest.fn()`), and state transition unit assertions.

---

## 4. Requirements for `ZavorthControlDashboardSuite.test.ts`

To ensure 100% pass rate with `npx jest tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` and clean `tsc --noEmit`:

1. **File Naming & Path**:
   - Target path: `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`
   - Extension MUST be `.test.ts`.

2. **Syntax Discipline**:
   - In `.test.ts` files, use `React.createElement(Component, props)` to instantiate React components. This avoids JSX syntax parse ambiguity in standard `.ts` files and compiles cleanly in both `ts-jest` and `tsc`.

3. **Import Conventions**:
   - Import target components using relative paths with `.js` extensions (e.g. `../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.js`) to align with ES module resolution mappings in `jest.config.js`.

4. **Component Coverage Matrix in Suite**:
   The suite must cover all 7 core requirements from `ORIGINAL_REQUEST.md`:
   - **R1: `ZavorthControlChatComposer`**:
     - 3 execution modes (`chat`, `goal`, `swarm`).
     - Dynamic model selection (`gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local`).
     - Reasoning levels (`low`, `medium`, `deep`).
     - Attachment chips with file-type icons and remove triggers.
     - Morphing Send / Stop button state.
   - **R2: `ZavorthControlSlashPopover`**:
     - Slash triggers (`/fork`, `/goal`, `/skills`, `/model`, `/doctor`, `/clean`).
     - Keyboard navigation affordances (Up/Down, Enter, Esc).
     - Integration contracts with core services (`GoalPlaneService`, `SwarmOrchestrator`, `DynamicModelCatalogService`, `ZavorthSessionForkEngine`, `CapabilityRegistry`, `ReadinessMatrix`, `SystemCleanupService`).
   - **R3: `ZavorthControlCodeBlock`**:
     - Language syntax badge, line numbers toggle.
     - Copy button with feedback.
     - "Run in Terminal" execution callback.
   - **R4: `ZavorthControlDiffViewer`**:
     - Additions (+) and removals (-) visualization.
     - File path and hunk headers.
     - Accept/Reject hunk callbacks.
   - **R5: `ZavorthControlArtifactsDrawer`**:
     - Slide-over panel with open/closed state.
     - File list with metadata (name, size, timestamp).
     - Preview and download triggers.
   - **R6: `ZavorthControlScrollPill` & `ZavorthControlToastContainer`**:
     - Floating jump-to-bottom indicator with unread count.
     - Glassmorphism toast notifications with auto-dismiss timers.
   - **R7: `ZavorthControlChatSurface`**:
     - Full surface integration mounting composer, code blocks, diff viewer, drawer, scroll pill, and toasts.

---

## 5. Potential DOM/Node Mock Requirements

| Browser API | Component Usage | Test / Node Handling Strategy |
|-------------|-----------------|-------------------------------|
| **Clipboard API** (`navigator.clipboard.writeText`) | `ZavorthControlCodeBlock` copy button | Component guards `typeof navigator !== 'undefined' && navigator.clipboard?.writeText`. Tests pass mock callbacks or mock `navigator.clipboard`. |
| **ResizeObserver** | Artifacts drawer / Chat timeline auto-resize | Component guards `typeof ResizeObserver !== 'undefined'`. No polyfill needed for static markup rendering. |
| **Scroll APIs** (`window.scrollTo`, `scrollTop`, `scrollHeight`) | `ZavorthControlScrollPill`, `ZavorthControlChatSurface` | Component guards `typeof window !== 'undefined'` and uses element ref checks (`elementRef.current?.scrollTo`). |
| **Keyboard Events** (`KeyboardEvent`) | `ZavorthControlSlashPopover`, `ZavorthControlChatComposer` | Component accepts standard React `onKeyDown` handlers; tests invoke `onKeyDown({ key: 'ArrowDown', preventDefault: jest.fn() })`. |
| **Timers** (`setTimeout`, `clearTimeout`) | Copy state feedback (2s reset), Toast auto-dismiss (4s) | Use `jest.useFakeTimers()` and `jest.advanceTimersByTime(...)` when testing timer state transitions. |
| **Drag & Drop** (`DragEvent`, `DataTransfer`) | `ZavorthControlChatComposer` file drops | Component accepts standard `onDragOver`, `onDragLeave`, `onDrop` handlers; tests pass mock event objects with `dataTransfer.files`. |

---

## 6. Clean Code & Architectural Invariants

All new components and test code must adhere to:
1. **English-First**: 100% of code, variables, types, UI text, comments, and test descriptions in English.
2. **Strict Typing (Zero `any`)**:
   - Explicit TypeScript interfaces for all component props, event handlers, and data models.
   - No `any` dynamic casts.
3. **Zero Dead Code**: No commented-out code, unused imports, or orphan variables.
4. **No Fake / Mocked Responses in Runtime**: Visual controls and slash commands must map to real agent service contracts (`GoalPlaneService`, `SwarmOrchestrator`, `DynamicModelCatalogService`, `ZavorthSessionForkEngine`, `CapabilityRegistry`, `SystemCleanupService`).
5. **Feature Preservation**: Preserve all existing chat surface capabilities and props without regressions.

---

## 7. Next Steps for Implementation Agent

1. Implement the 7 components in `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`:
   - `ZavorthControlChatComposer.tsx`
   - `ZavorthControlSlashPopover.tsx`
   - `ZavorthControlCodeBlock.tsx`
   - `ZavorthControlDiffViewer.tsx`
   - `ZavorthControlArtifactsDrawer.tsx`
   - `ZavorthControlScrollPill.tsx`
   - `ZavorthControlToastContainer.tsx`
2. Update `ZavorthControlChatSurface.tsx` to mount and integrate all new components.
3. Update `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css` with dark/light glassmorphic styling and CSS animations.
4. Create `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` verifying all components.
5. Validate with `npx jest tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` and `npm run surfaces:check`.
