---
name: clean-code
description: Mandatory software engineering and clean code standards covering agnosticism, zero vendor lock-in, English-first codebases, i18n localization, minimal essential comments, no dead code, strict typing, feature preservation, and scalable modular architecture.
---

# Clean Code & Universal Engineering Standards

This skill defines mandatory architectural, coding, and engineering standards for all agents, tools, and systems.

---

## 1. Zero Dead Code & Repository Purity
- **No Dead Code**: Never leave commented-out code blocks, unused imports, orphan variables, or forgotten debugging lines.
- **Repository Hygiene**: Do not dump roadmaps, temporary test scripts, or scratch files into production repositories. All scratch files must live exclusively in designated session scratch directories.
- **Single Responsibility**: Every module, class, and function must have a well-defined single responsibility. Avoid monolithic "do-all" files.

---

## 2. Feature Preservation & Anti-Regression
- **Strict Feature Preservation**: Never delete, strip, or remove existing project capabilities, modules, or features during refactoring unless you rewrite them to be completely identical or superior, or upon explicit user instruction.
- **No Lazy Placeholders**: Never output placeholders like `// ... rest of code remains the same`. Deliver full, functional code files.
- **Contract Integrity**: Never break public function signatures, exported contracts, or interfaces without migrating all consumers and unit tests simultaneously.

---

## 3. Minimal & Essential Comments Policy
- **Code as Documentation**: Code must be clear and self-documenting through precise, descriptive naming and clear structure.
- **Prohibited**:
  - Obvious comments stating what the code already shows (e.g., `// loop through items`).
  - Stale or superfluous engineering markers, wave/phase tags (e.g., `// Phase 1`, `// Wave 2`).
  - Irrelevant external brand references or conversational filler.
- **Permitted Only**:
  - Explanations of non-obvious algorithmic complexity or mathematical formulas.
  - Formal public API contracts (standard docstrings / JSDoc / TSDoc).
  - Critical security invariants and safety gate notices.

---

## 4. Minimal, Justified Regex & Agnostic Intelligence
- **Avoid Fragile Parsing**: Do not rely on arbitrary heuristics, rigid single-language keyword triggers, or brittle regular expressions.
- **LLM-Centered Decision Engine**: Where dynamic interpretation, classification, routing, or intent recognition are needed, place the central LLM at the core of the decision flow to ensure language-agnostic intelligence unified with existing agent capabilities.
- **Strict Regex Justification**: Regular expressions are ONLY permitted if proven to be the single best, most efficient, or only viable technical path for the feature. They must be strictly typed, well-bounded, and backed by comprehensive unit tests covering edge cases.

---

## 5. English-First Codebase (EN-First) & Mandatory i18n
- **Primary Language**: 100% of the codebase must be in English. This includes variable names, functions, classes, interfaces, types, file names, commit messages, and technical documentation.
- **Zero PT-BR in Code**: Portuguese strings, comments, or markers outside dedicated internationalization files (`locales/` or `i18n/`) are strictly prohibited.
- **i18n by Default**: All user-facing surfaces (Frontend, Desktop, CLI, Web) must be built from day one with i18n support.
- **Auto-Detection**: The frontend must auto-detect the user's machine/browser language (e.g., via `navigator.language` or system locale) and load the appropriate locale dictionary dynamically with fallback to English (`en-US`).

---

## 6. Provider-Agnostic, Pluggable & Scalable Architecture
- **Inversion of Control & SOLID**: Never hardcode direct dependencies on a single proprietary LLM or cloud vendor (Gemini, OpenAI, Anthropic, Ollama, etc.).
- **Pluggable Adapters**: All core capabilities (vision, audio, text generation, vector storage, web search) must depend on modular interfaces and adapter patterns.
- **Local-First & Privacy**: Architecture must prioritize offline/local execution capability first, allowing cloud providers to be dynamic, optional, user-configured plug-ins.

---

## 7. Strict Typing & Resilient Error Handling
- **Strict Typing Policy**: In typed languages (TypeScript, Python typed, Rust, Go), the `any` type and untyped dynamic casting are strictly prohibited unless mathematically proven to be the only and best route. All interfaces, inputs, and outputs must be strongly typed.
- **Boundary Validation**: Validate all external inputs at system boundaries using schemas (Zod, Pydantic, JSON Schema).
- **No Silent Catches**: Catching errors and silently discarding them (`catch (e) {}`) is forbidden. Every exception must be typed, logged with descriptive context, and handled cleanly.
- **Graceful Degradation**: Fallbacks must degrade smoothly without taking down the main runtime.

---

## 8. Mandatory Pre-Completion Automated Verification Gate
- **Verification Before Done**: Before declaring any task, feature, or fix complete, always execute:
  1. **Typecheck** (`tsc --noEmit`, `mypy`, etc.)
  2. **Linter & Hygiene Check**
  3. **Unit / Integration Tests**
- The task is only complete when all verification suites pass cleanly with zero regressions.
