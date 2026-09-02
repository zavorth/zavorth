---
name: clean-code
description: Mandatory software engineering and clean code standards covering agnosticism, zero vendor lock-in, English-first codebases, i18n localization, minimal essential comments, no dead code, strict typing, feature preservation, and scalable modular architecture.
---

# Clean Code & Universal Engineering Standards

This skill defines mandatory architectural, coding, and engineering standards for all agents, tools, and systems.

## 1. Zero Dead Code & Repository Purity
- **No Dead Code**: Never leave commented-out code blocks, unused imports, orphan variables, or forgotten debugging lines.
- **Repository Hygiene**: Do not dump roadmaps, temporary test scripts, or scratch files into production repositories. All scratch files must live exclusively in designated session scratch directories.
- **Single Responsibility**: Every module, class, and function must have a well-defined single responsibility. Avoid monolithic "do-all" files.

## 2. Feature Preservation & Anti-Regression
- **Strict Feature Preservation**: Never delete, strip, or remove existing project capabilities, modules, or features during refactoring unless you rewrite them to be completely identical or superior, or upon explicit user instruction.
- **No Lazy Placeholders**: Never output placeholders like `// ... rest of code remains the same`. Deliver full, functional code files.
- **Contract Integrity**: Never break public function signatures, exported contracts, or interfaces without migrating all consumers and unit tests simultaneously.

## 3. Minimal & Essential Comments Policy
- **Code as Documentation**: Code must be clear and self-documenting through precise, descriptive naming and clear structure.
- **Prohibited**:
  - Obvious comments stating what the code already shows.
  - Stale or superfluous engineering markers, wave/phase tags.
  - Irrelevant external brand references or conversational filler.
- **Permitted Only**:
  - Explanations of non-obvious algorithmic complexity or mathematical formulas.
  - Formal public API contracts (standard docstrings / JSDoc / TSDoc).
  - Critical security invariants and safety gate notices.

## 4. Minimal, Justified Regex & Agnostic Intelligence
- **Avoid Fragile Parsing**: Do not rely on arbitrary heuristics, rigid single-language keyword triggers, or brittle regular expressions.
- **LLM-Centered Decision Engine**: Where dynamic interpretation, classification, routing, or intent recognition are needed, place the central LLM at the core of the decision flow.
- **Strict Regex Justification**: Regular expressions are ONLY permitted if proven to be the single best, most efficient, or only viable technical path for the feature.

## 5. English-First Codebase (EN-First) & Mandatory i18n
- **Primary Language**: 100% of the codebase must be in English.
- **Zero PT-BR in Code**: Portuguese strings, comments, or markers outside dedicated internationalization files are strictly prohibited.
- **i18n by Default**: All user-facing surfaces must be built from day one with i18n support.

## 6. Provider-Agnostic, Pluggable & Scalable Architecture
- **Inversion of Control & SOLID**: Never hardcode direct dependencies on a single proprietary LLM or cloud vendor.
- **Pluggable Adapters**: All core capabilities must depend on modular interfaces and adapter patterns.
- **Local-First & Privacy**: Architecture must prioritize offline/local execution capability first.

## 7. Strict Typing & Resilient Error Handling
- **Strict Typing Policy**: Zero `any` types. All interfaces, inputs, and outputs must be strongly typed.
- **Boundary Validation**: Validate all external inputs at system boundaries using schemas.
- **No Silent Catches**: Catching errors and silently discarding them is forbidden.
- **Graceful Degradation**: Fallbacks must degrade smoothly without taking down the main runtime.

## 8. Mandatory Pre-Completion Automated Verification Gate
- **Verification Before Done**:
  1. Typecheck (`npm run runtime:check`)
  2. Linter & Hygiene Check
  3. Unit / Integration Tests (`npx jest`)
