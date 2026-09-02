## 2026-09-02T05:39:29Z

You are Worker M4 for the Zavorth project (Milestone 4: Universal Media Unfurl Pipeline).

Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m4/
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Original Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
Project Blueprint: c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
Survey Analysis: C:\Users\ermys\.gemini\antigravity\brain\c04bac7b-13cf-41a0-b404-c0b84d9cc5a5\analysis.md
Clean Code Standards: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Exclusively Owned Files to Create/Modify:
- `src/services/media/ZavorthMediaUnfurlPipeline.ts`
- `tests/services/media/ZavorthMediaUnfurlPipeline.test.ts`

Requirements:
1. Implement R7 `ZavorthMediaUnfurlPipeline.ts` adhering strictly to the contract in PROJECT.md:
   - SSRF-safe URL validation (blocking private/loopback/cloud metadata IPv4/IPv6 ranges: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.169.254, ::1, fc00::/7, fe80::/10 unless `allowLocalFetch: true`).
   - OpenGraph / Twitter card metadata extraction using `jsdom`.
   - Article body and clean text extraction using `@mozilla/readability`.
   - PDF document text and outline extraction using `pdfjs-dist`.
   - Direct image, video, and audio MIME detection.
   - In-memory / SQLite TTL caching.
   - Dual projection outputs: compact markdown prompt context for LLMs + structured JSON card data for UI rendering.
2. Write comprehensive unit test suites in `tests/services/media/ZavorthMediaUnfurlPipeline.test.ts` (using test HTML/PDF mocks and `allowLocalFetch: true` to prevent external network calls).
3. Ensure 100% English-First codebase, zero `any` types, strict typing, clean comments, zero dead code.
4. Run your test suite via `npx jest tests/services/media/ZavorthMediaUnfurlPipeline.test.ts --runInBand` and verify typechecking via `npm run runtime:check`.
5. Write your handoff report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m4/handoff.md` and send a message to parent with the results.
