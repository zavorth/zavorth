# ADR-009: PrismUI Marco 0 (IoC Foundation & Pure Injection) & Marco 1 (Native Templates Outside the Domain)

- Status: Accepted
- Date: 2026-10-30
- Scope: `ServiceRegistry`, `surfaceRuntimeFactories`, `ChatWidgetStreamingService`, `IdleCompactionService`, `NestedSessionReporter`, `IPrismTemplateRepository`, `TemplateDescriptor`, `src/infrastructure/canvas/templates/`

## Context

PrismUI is the sovereign universal morphic surface of Zavorth. In previous phases:
1. Streaming and compaction services (`ChatWidgetStreamingService`, `IdleCompactionService`, `NestedSessionReporter`) were coupled to static singleton patterns (`.getInstance()`) and lacked pure dependency injection of the canonical `AgentRunRuntimeEventBus`.
2. Rendering rich UI dynamically in the sandboxed iframe required the LLM to write verbose HTML/CSS/JS for common patterns (such as metric cards, data tables, line/bar charts, forms, maps, timelines), consuming disproportionate token budgets (1,500-3,000 tokens per widget) and risking inconsistencies.
3. Concrete HTML/CSS templates were initially proposed inside the domain core, risking DDD boundary erosion.

## Alternatives Considered

1. **Proprietary Compact Streaming Language (e.g. OpenUI Lang).**
   - *Rejected:* Requires building, maintaining, and shipping custom lexers, parsers, and AST interpreters in both client and runtime. Introduces vendor lock-in, lacks syntax familiarity for standard web tools, and introduces fragile edge cases.
2. **Hardcoded Intent Heuristics & Rigid Component Catalogue.**
   - *Rejected:* Forcing specific UI components via regex triggers or fixed widget types restricts generative creativity and violates Zavorth's anti-fragility guidelines.
3. **Pure IoC Injection + Native Macro-Templates in Infrastructure (Chosen).**
   - *Accepted:* Connect `AgentRunRuntimeEventBus` via pure IoC container resolution in `ServiceRegistry` using the `registerOnce` pattern. Define typed domain contracts (`IPrismTemplateRepository`, `TemplateDescriptor`) in `src/domain/surface/contracts/` validated strictly with Zod schemas. Host concrete templates (`chart.html`, `table.html`, `metric.html`, `card.html`, `form.html`, `map.html`, `timeline.html`) strictly in infrastructure (`src/infrastructure/canvas/templates/`). Guide the LLM via `PrismPromptGenerator` to leverage native macro-templates for 60-70% token savings while keeping arbitrary HTML/CSS/JS execution fully supported.

## Decision

1. **Marco 0 (IoC Foundation):**
   - `surfaceRuntimeFactories` registers `ChatWidgetStreamingService`, `IdleCompactionService`, and `NestedSessionReporter` with factory functions receiving `ServiceResolver`, resolving and injecting `ServiceTokens.AgentRunRuntimeEventBus` cleanly.
   - `ChatWidgetStreamingService` constructor accepts an injected event bus and allows direct invocation `emitStream(payload)` without forcing callers to manage singletons or bus instances.
2. **Marco 1 (Native Templates Outside Domain):**
   - Domain contracts created under `src/domain/surface/contracts/`: `IPrismTemplateRepository.ts` and `TemplateDescriptor.ts` (with strict Zod schemas for properties and metadata).
   - Concrete template assets and repository implemented under `src/infrastructure/canvas/templates/`: `PrismTemplateRepository.ts`, `PrismPromptGenerator.ts`, `CardViewTemplate.ts`, and pre-injected HTML templates.
   - Deterministic AST/schema validation: when a macro-template expansion fails, `ShowWidgetTool` captures the error cleanly and reports structured diagnostics to the agent loop without recursive hidden LLM calls.

## Consequences

### Positive
- Production singletons eliminated; dependencies are strictly injected via the IoC container.
- DDD domain boundary remains pure and compliant with `scripts/ddd-boundary-check.mjs`.
- Token consumption for standard UI interactions reduced by 60-70% using macro-templates.
- Full universal HTML/CSS/JS sandbox capability remains 100% available for bespoke visual requirements.
- 100% backwards compatible with existing test suites and services.

### Negative / Trade-offs
- Adding new macro-templates requires defining both the Zod schema descriptor and corresponding degradation logic.

## Reversal Cost

Low: `IPrismTemplateRepository` is an interface. The underlying template storage, compilation strategy, or rendering target can be swapped by registering a different implementation under `ServiceTokens.PrismTemplateCatalog` without modifying any domain or caller logic.
