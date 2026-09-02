# Clean Code & Universal Engineering Standards

This skill defines mandatory architectural, coding, and engineering standards for all agents, tools, and systems.

## 1. Zero Dead Code & Repository Purity
- **No Dead Code**: Never leave commented-out code blocks, unused imports, orphan variables, or forgotten debugging lines.
- **Repository Hygiene**: Do not dump roadmaps, temporary test scripts, or scratch files into production repositories.
- **Single Responsibility**: Every module, class, and function must have a well-defined single responsibility.

## 2. Feature Preservation & Anti-Regression
- **Strict Feature Preservation**: Never delete, strip, or remove existing project capabilities during refactoring.
- **No Lazy Placeholders**: Never output placeholders like `// ... rest of code remains the same`. Deliver full, functional code.
- **Contract Integrity**: Never break public function signatures, exported contracts, or interfaces.

## 3. Minimal & Essential Comments Policy
- Code must be clear and self-documenting through precise, descriptive naming.
- Prohibited: Obvious comments, stale engineering markers, conversational filler.

## 4. Minimal, Justified Regex & Agnostic Intelligence
- Avoid fragile parsing or brittle regular expressions.

## 5. English-First Codebase (EN-First) & Mandatory i18n
- 100% of the codebase must be in English.

## 6. Provider-Agnostic, Pluggable & Scalable Architecture
- Inversion of Control & SOLID.

## 7. Strict Typing & Resilient Error Handling
- Strict typing policy (Zero `any`).
- Boundary validation and resilient error handling.

## 8. Mandatory Pre-Completion Automated Verification Gate
- Automated verification (typecheck, linter, tests) before declaring done.
