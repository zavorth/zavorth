# Zavorth Architecture: Capability Seams Specification

This document establishes the official capability seams and modular boundaries of the Zavorth autonomous agent system. Every seam adheres strictly to Inversion of Control (SOLID), zero vendor lock-in, strict typing, and fail-safe graceful degradation.

---

## 1. Architectural Philosophy & The Seam Model

A **Capability Seam** is an explicit, strictly typed boundary between two decoupled subsystems where:
1. **Zero Tight Coupling**: Neither subsystem directly instantiates or assumes private internal state of the other.
2. **Pluggable Inversion of Control**: External capabilities (LLMs, storage, git, plugins) enter via contracts and dependency injection.
3. **Fail-Safe & Graceful Degradation**: If an external provider, tool, or sidecar fails, the boundary fails closed with structured diagnostics without taking down the core agent loop.

```mermaid
flowchart TD
    subgraph Declarative Configuration [Seam 6]
        Compose["zavorth.compose.yml<br/>(Stack & Provider Composition)"]
    end

    subgraph Agent Runtime Core [Seam 1 & 2]
        LLM["Seam 1: LLM Provider Seam<br/>(ILlmProvider, ModelCatalog, Fallback)"]
        Tools["Seam 2: Tool & Security Seam<br/>(ToolRegistry, Disposers, Cognitive Firewall)"]
    end

    subgraph Extensibility & Hooks [Seam 3]
        Plugins["Seam 3: Plugin SDK Seam<br/>(Sandboxed Context, Waterfall Hooks)"]
    end

    subgraph Multi-Agent Delegation [Seam 4]
        Swarm["Seam 4: Swarm Worktree Seam<br/>(BackgroundSwarmManager, GitWorktreeManager)"]
    end

    subgraph Memory & Learning [Seam 5]
        Memory["Seam 5: Memory Evolution Seam<br/>(SessionPersistence, Auto-Consolidation)"]
    end

    Compose --> LLM
    Compose --> Tools
    Compose --> Plugins
    Compose --> Swarm
    Compose --> Memory
    LLM <--> Tools
    Tools <--> Plugins
    LLM <--> Swarm
    LLM <--> Memory
```

---

## 2. The 6 Capability Seams

### Seam 1: LLM Provider & Dynamic Model Catalog Seam
- **Primary Contracts**: `ILlmProvider`, `ModelDefinition`, `ModelCapabilityRegistry`.
- **Location**: `src/providers/`, `src/services/providers/catalog/`.
- **Seam Boundary**:
  - All inference requests pass through the pluggable `ILlmProvider` interface.
  - The runtime resolves capabilities via `DynamicModelCatalogService.getModel(modelId, providerId)` using data-driven schemas rather than fragile vendor prefix sniffing.
  - Visual context compression is fail-closed: uncertified models bypass in 0ms without rasterization overhead.

### Seam 2: Tool Registry, Disposers & Cognitive Firewall Seam
- **Primary Contracts**: `BaseTool`, `ToolRegistry`, `ToolDisposer`, `AgentToolSecurityDefinition`.
- **Location**: `src/tools/`, `src/security/`, `src/cognitive-firewall/`.
- **Seam Boundary**:
  - Tools declare schemas, risk levels, and optional `dispose()` lifecycle teardowns.
  - The registry provides atomic unregistration (`unregister(name)`) and mass teardown (`clear()`), executing disposers safely to prevent open timer or socket leaks.
  - High-risk operations (e.g. dynamic module installation) require explicit operator confirmation (`requiresConfirmation: true`).

### Seam 3: Plugin SDK & Waterfall Hooks Seam
- **Primary Contracts**: `ZavorthPlugin`, `PluginContext`, `PluginLifecycleHooks`, `PluginSdkRegistry`.
- **Location**: `src/plugin-sdk/`.
- **Seam Boundary**:
  - External capabilities plug into the system via sandboxed contexts with strictly bounded permissions (`filesystem.read`, `network`, etc.).
  - Lifecycle hooks support two execution topologies:
    1. **Waterfall Mode (`executeWaterfall`)**: Sequential pipe where hook $n$ feeds its transformed output into hook $n+1$ (essential for prompt sanitization, input filters, and output transforms).
    2. **Broadcast Mode (`executeBroadcast`)**: Parallel notification for metrics, audits, and non-blocking side-effects.

### Seam 4: Swarm Multi-Agent & Git Worktree Isolation Seam
- **Primary Contracts**: `BackgroundSwarmManager`, `GitWorktreeManager`, `IsolatedWorktreeSubagentRunner`.
- **Location**: `src/agents/swarm/`, `src/agents/worktree/`.
- **Seam Boundary**:
  - Autonomous background specialists are prohibited from performing unisolated file edits in the user's primary working tree.
  - Each task generates an isolated worktree branch (`.zavorth/worktrees/wt_<taskId>`).
  - Specialists execute within their worktree directory; upon task completion, structured diff receipts are captured, changes are committed or cleaned up, and zero workspace clobbering occurs.

### Seam 5: Memory Osmosis & Session Lifecycle Seam
- **Primary Contracts**: `SessionPersistenceService`, `AutonomousMemoryConsolidationService`, `AutonomousMemorySessionLifecycleBridge`.
- **Location**: `src/storage/`, `src/services/memory/`.
- **Seam Boundary**:
  - Session lifecycle events (`created`, `updated`, `closed`) decouple UI presentation from storage drivers.
  - Closing a session triggers asynchronous background consolidation: conversational turns are scanned, engineering facts are extracted, and long-term rules are written to `ProjectEvolutionMemoryService` without delaying user feedback.

### Seam 6: Declarative Orchestration Seam (`zavorth.compose.yml`)
- **Primary Contracts**: `ZavorthComposeConfig`, `ZavorthComposeParserService`.
- **Location**: `zavorth.compose.yml`, `src/services/compose/`.
- **Seam Boundary**:
  - Projects define their entire agentic runtime stack declaratively in YAML.
  - Defines primary LLM, fallbacks, memory consolidation schedules, swarm worktree isolation policies, and active tool manifests.
