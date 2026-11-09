# apps/zavorth-desktop/src/ — Architecture, Contracts & DDD Guidelines

Applies on top of the root `AGENTS.md` and repository clean-code invariants.

---

## 1. Native Sovereign Desktop Architecture

The Zavorth Desktop is a sovereign Electron + React client communicating with the native Zavorth Node.js runtime over JSON-RPC duplex WebSocket (`requestGateway(method, params)`).

* **Core Runtime:** Managed natively in Node.js via `ZavorthProcessSupervisor`. Zero Python dependencies or external CLI runners.
* **Shared Contracts:** Consumes `@zavorth/shared` from `apps/shared/`.
* **Zero Legacy DNA:** Exposes exclusively `window.zavorthDesktop` via typed preload bridges (`src/domain/`).

---

## 2. Domain-Driven Design (DDD) Layer Boundaries

```
src/
├── presentation/   # UI Views, Panels, Components, i18n and Presentation Hooks
├── application/    # Orchestration Use Cases (Turn Loop, Session Canvas, Runtime Coordinator)
├── domain/         # Pure Entities, Value Objects, Port/Bridge Contracts
└── infrastructure/ # Electron IPC Adapters, Control Socket Client, Domain Persistence
```

1. **Presentation Layer (`src/presentation/` & `src/app/`)**:
   - Pure UI rendering and interaction logic.
   - User-facing text must consume `src/i18n/` catalogs (`t('...')`).
   - Accessible, human, warm and clear tone of voice.

2. **Application Layer (`src/application/`)**:
   - Orchestrates workflows between UI and domain/infrastructure.
   - Example use cases: `AgentTurnLoopUseCase`, `WorkspaceCanvasManager`, `RuntimeSettingsUseCase`.

3. **Domain Layer (`src/domain/`)**:
   - Framework-independent domain contracts, entities, and value objects.
   - Contains repository interfaces and IPC contract definitions.

4. **Infrastructure Layer (`src/infrastructure/`)**:
   - Technical implementations: `electron-bridge`, `control-socket`, and semantic persistence.
   - Semantic keys: `zavorth.canvas.session_matrix`, `zavorth.canvas.view_preferences`.

---

## 3. Localization & Tone Invariant

* **Tone of Voice:** Clear, direct, competent, and warm. Avoid dense technical jargon or esoteric filler.
* **Placeholder Safety:** All interpolated tokens (`{count}`, `{name}`, `{path}`) must be strictly preserved across locales.
