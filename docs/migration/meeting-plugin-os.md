# Canonical Meeting runtime

Zavorth ships Google Meet, Zoom Meetings, Microsoft Teams, and Slack Huddles as first-party Plugin OS adapters. The agent owns their shared runtime; `apps/zavorth-cockpit` remains frozen reference material.

## Capabilities

Each adapter exposes `meeting.<provider>.runtime` with these actions:

- `setup`: `status`, `open-login`, or `test`.
- `join`: provider HTTPS Meeting URL, `transport: "chrome"`, `agentId`, and `transcribe`, `agent`, or `bidi` mode.
- `status`, `transcript`, and `leave`: canonical session lifecycle and resumable transcript access.

The same handlers back natural-language Plugin OS tools and the gateway/Desktop Meeting controls. No MCP or second adapter loader is involved.

## Modes

- **Transcribe:** joins without microphone access, enables available provider captions, and captures the final caption buffer on leave. It does not use realtime cloud credentials. A successful provider home-page test does not prove captions; readiness requires an observed caption in an active Meeting.
- **Agent:** streams isolated remote PCM16 audio through the explicitly selected streaming transcription provider, batches completed participant turns, consults the canonical Zavorth agent, and speaks the answer through the explicitly selected PCM16 TTS provider.
- **Bidi:** streams the same isolated audio through the explicitly selected realtime voice provider, with automatic server voice-activity responses. The bundled OpenAI adapter can delegate substantive requests to the canonical agent.

Agent and bidi modes inject returned PCM16 audio through a synthetic browser microphone. Remote RTC/media tracks and synthetic output tracks are kept separate. Joining fails if the selected provider sessions, remote-audio capture, or output injection cannot be verified. Meeting audio is untrusted input; canonical-agent tools use the configured Meeting tool policy, and interrupted or stopped consultations cannot publish late replies.

## Configuration

Provider selection and non-secret preferences are governed through the `system_config` subsystem `meeting`: default mode, `voiceProvider`, `transcriptionProvider`, `ttsProvider`, `toolPolicy`, guest identity, browser profile, and timeouts. Credentials stay in the `providers` subsystem. Omitting `mode` on setup or join resolves the governed provider mode, then `agent`.

Browser selection belongs to the `browser` subsystem and one shared runtime. A provider `executablePath` is honored only when it matches the shared runtime executable; otherwise setup fails closed and points to the `browser` subsystem.

Browser options per provider are `profileDirectory`, `executablePath`, `headless`, `guestName`, `autoJoin`, `navigationTimeoutMs`, and `joinTimeoutMs`. Persistent profiles default to `.zavorth/meeting/browser-profiles/<provider>` in the active workspace.

No realtime provider is selected implicitly. Agent STT/TTS resolution checks explicitly injected providers first, then Adapter Fabric, then compatible specialized Plugin OS bindings. A Fabric speech adapter participates only when its registration declares `meeting.pcm16WavInput` for STT or `meeting.pcm16WavOutput` for TTS. Provider aliases resolve to the canonical provider ID; ambiguous, malformed, unavailable, credential-less, or incompatible registrations fail closed instead of falling through to a default.

The bundled OpenAI bindings expose realtime voice as `openai`, streaming transcription as `openai-compatible-whisper` (alias `openai`), and PCM16 TTS as `openai-compatible-tts` (alias `openai`). Built-in Gemini STT/TTS remain declarative configurations in the same unified HTTP transports: both declare the required Meeting PCM16 capability and the aliases `google` and `gemini`. Bidi remains limited to explicitly selected `realtime_voice` providers.

Bidi configuration:

```json
{
  "realtime": {
    "voiceProvider": "openai",
    "toolPolicy": "safe-read-only",
    "providers": {
      "openai": {
        "model": "gpt-realtime",
        "voice": "marin"
      }
    }
  }
}
```

Agent configuration:

```json
{
  "realtime": {
    "transcriptionProvider": "openai",
    "ttsProvider": "openai",
    "toolPolicy": "safe-read-only",
    "turnDebounceMs": 900
  }
}
```

Gemini agent example, using the built-in declarative STT/TTS adapters through the `google` alias:

```json
{
  "realtime": {
    "transcriptionProvider": "google",
    "ttsProvider": "google",
    "toolPolicy": "safe-read-only",
    "turnDebounceMs": 900,
    "providers": {
      "gemini": {
        "language": "en-US",
        "voiceId": "Kore"
      }
    }
  }
}
```

Provide `GEMINI_API_KEY` (or its accepted `GOOGLE_API_KEY` alias) for Gemini, or `OPENAI_API_KEY` for the OpenAI bindings, to the Zavorth agent process. `realtime.apiKey` exists for configuration already resolved from a secret store; do not hardcode keys. Provider-specific options can be placed under `realtime.providers.<canonical-provider-id>` to avoid collisions; aliases are canonicalized before lookup, and nested provider maps are removed before scoped configuration reaches an adapter. When one canonical provider supplies both STT and TTS, omit modality-specific model overrides and let each built-in adapter use its own declared default model. Optional shared settings include `audioBridgeTimeoutMs` (1–60 seconds) and, for agent mode, `turnDebounceMs` (0–5 seconds). Realtime connection, model, voice, transcription, and TTS options remain provider-owned and validated at the adapter boundary.

Cloud audio processing is opt-in and occurs only for agent/bidi sessions after explicit provider selection. Credentials are not included in setup results, health, or transcripts. `transcribe` never requires these credentials.

## Readiness and acceptance

Installation readiness means the adapter, runtime, and Chromium executable are present. User readiness separately requires observed account/media/caption/realtime evidence for the selected mode. Use guided setup to open a retained sign-in page and inspect configuration.

Deterministic tests and a controlled Chromium PCM capture/injection check verify internal behavior only. They do not establish provider selectors, external captions, account admission, realtime credentials, or actual Meeting listen/speak/leave behavior. Complete those checks with configured accounts and real Meetings before declaring external acceptance.

## Verification snapshot (2026-12-02)

- Final speech tests passed `19/19` suites and `130/130` tests after the last source/test cleanup and typing/fixture corrections. The preceding complete F2-focused regression passed `25/25` suites and `171/171` tests before that cleanup; every production file changed afterward is included in the later speech tests and bounded TypeScript graphs. Focused production TypeScript, three bounded test TypeScript graphs, and focused source/test ESLint completed without diagnostics.
- A real, non-mocked Gemini round trip passed through Adapter Fabric and the Meeting PCM16 boundaries. Gemini TTS produced `225166` bytes of non-silent mono PCM16 at `24000` Hz (`4691 ms`, RMS `0.13144923777164338`), wrapped into a valid WAV. The bounded Meeting STT session transcribed that audio as `The Velvet Compass opens 17 Silver Gates.`, preserving the non-sensitive proof phrase. Sanitized evidence is in `C:\Users\ermys\AppData\Local\Temp\opencode\f2-gemini-real-provider-proof.json`.
- This proves provider audio integration, not external Meeting acceptance. It does not prove provider account admission, Meeting captions, another participant, browser media permission, leave behavior, or response quality.
- Build/package remains open. A 4 GiB root runtime build exceeded `600 s` without a TypeScript diagnostic and was stopped with no residual process. The machine then reported under `700 MB` free of `7853 MB` on every check, so further build, package, SDK, typecheck, Jest, and Electron execution was intentionally deferred. A light post-merge re-check confirmed `module-sdk-export:check` passes `9/9` static rules, while `dist:freshness` fails because the newest source (`MeetingBrowserDriver.ts`, `2026-12-02T13:48:33Z`) is newer than the newest `dist` artifact (`2026-11-30T20:07:28Z`). Current `dist` freshness and package contents are not inferred from older evidence; a full `runtime:build` is required. The new-package Electron binary now exists, and the changed real-provider harness passes `node --check`, but it has not run.
- The changed real-provider Electron harness has not run in this round. It requires a resource-safe window and a warning because Electron can open visible windows. `RUN_MEETING_EXTERNAL_ACCEPTANCE=1`, real Meetings, authorized accounts, a second participant, and media permission remain unavailable.
- The F3 native Electron harness (`apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs`) exited `0` on 2026-12-02 with every native stage green, including Cockpit `meeting.status.runtimeReady === false`, `meeting.join` preserving `meeting_runtime_unavailable` through the renderer IPC boundary, zero active Meeting sessions, exactly-once restart recovery, and `RESIDUAL_ELECTRON_COUNT=0`. The harness composes `WebAppService` without `pluginOs`, so this is fail-closed and native-surface evidence only; it does not establish positive production Meeting composition or external provider acceptance.

## Verification snapshot (2026-11-30)

- Focused default-heap Jest verification passed `105` tests across `18` suites: Meeting `55/55`, bootstrap/provider/media `12/12`, Plugin OS `26/26`, Cockpit control `6/6`, and real `WebAppService` production composition `6/6`. Production composition covers both fail-closed behavior without Plugin OS and explicit positive Meeting adapter wiring.
- Desktop focused context/client checks passed `13/13`; renderer and Electron typechecks, the Electron bundle, and Vite build passed (`12949` modules transformed). The complete sequential Desktop run passed `75/75` suites and `547/547` tests in `317.87 s` wall time (Vitest reports `294.52 s`).
- Deterministic native retry 38 exited `0`, reported `ok: true`, passed its targeted native surfaces, real profile-worker/PTY checks, and exactly-once restart recovery, and left zero residual test Electron processes. Its harness omits `pluginOs`, so `meeting_runtime_unavailable` proves fail-closed behavior only; it is not positive production Meeting composition or external provider acceptance.
- Static scans found no OpenClaw/Cockpit references under `src/domain/meeting` or the first-party Meeting plugins. Root surface syntax validated `1019` TS/TSX files; import integrity passed with `6416` files, `23091` specifiers, and `0` broken imports. DDD and agnostic-ratchet gates passed.
- Full root build and package acceptance remain open: normal-memory root `tsc` and `tsc -p tsconfig.ops.json` exhausted the default heap without TypeScript source diagnostics. A focused default-heap build of all `25` Meeting source files exited `0` and emitted `25` JavaScript plus `25` declaration artifacts. The subsequent `npm pack --dry-run --json --ignore-scripts` passed the Meeting content verifier (`66` required files, `28668` package entries), and dist freshness passed. These focused checks supersede the initial incomplete `13/25` package inspection, but do not accept the full root build/package. The module SDK export check remains blocked by unrelated missing Worker 4 files. No larger heap was used.
- `OPENAI_API_KEY` and `RUN_MEETING_EXTERNAL_ACCEPTANCE=1` remain absent. Real provider/OpenAI Realtime acceptance still requires authorized accounts, Meetings, another participant, media permission, credentials, and explicit acceptance execution.

## OpenClaw comparison and acceptance boundary

The lifecycle review compared the canonical runtime with OpenClaw's session runtime, realtime engines/output owner, provider prejoin/admission adapters, and caption observers. The following matrix separates implemented behavior from evidence that still requires external acceptance.

| Area | Canonical behavior | Evidence and remaining gate |
| --- | --- | --- |
| Connection | Plugin OS selects providers dynamically by ID or alias; sessions validate configuration, bound input backpressure, and fail closed when connection or audio readiness is absent. | Deterministic provider protocols and production composition are covered. Real OpenAI connections are unverified without credentials. |
| Admission | Persistent profiles, guest names, browser continuation, lobby waiting, login/passcode/CAPTCHA/media-permission errors, join timeout, and verified in-call state are distinct. Slack confirmation and multi-device prompts fail closed; its preview microphone/camera are muted/turned off before Join. Slack ownership is bound to the requested channel/workspace after owned prejoin, pre-existing active calls and cross-channel navigation are rejected, and asynchronous Join/Leave probes revalidate authority. | Lifecycle regressions cover fail-closed decisions, generated Slack prejoin behavior, foreign-call conflicts, workspace binding, Join settling, stale probes, and Leave gating in a controlled DOM. Real host admission and provider DOM changes remain external gates for all four services. |
| Media | Remote RTC/media audio is isolated from synthetic output; PCM16 input, source sample rates, bounded queues, serialized writes, and final drain are owned by one participation factory. Capture, output, and attachment recheck session/page authority after asynchronous work; synthetic clones are tracked and stopped on cleanup or failed acquisition. | Controlled Chromium previously established non-silent input/output and clone-stop safety. Ownership-loss and stale-authority regressions suppress PCM, captions, and output internally. Actual Meeting track acceptance remains unverified. |
| Transcription | Transcribe mode owns provider captions independently of realtime credentials. Agent mode uses continuous streaming STT; bidi mode uses the selected voice provider's transcription events. | Protocol and final-persistence regressions are internal evidence only. Real caption/STT quality and language coverage are not accepted. |
| Speaker attribution | Provider caption authors are preserved when exposed; Google Meet's leading caption line supplies its speaker. Realtime STT labels mixed remote audio as `Meeting audio`. | Generated-page and normalization regressions cover the supported DOM structure. There is no claim of diarization or per-person attribution for mixed realtime audio. |
| Turn-taking | Agent mode debounces completed STT turns before canonical consultation; bidi mode uses server VAD. | Timers and routing are deterministic in tests. Natural multi-speaker phrasing requires real Meeting evaluation. |
| Comprehension and response | Agent mode uses the canonical agent between STT and TTS. Bidi can delegate substantive OpenAI function calls to the same agent with bounded context and explicit tool policy. | Tool-policy, cancellation, duplicate-call, and late-reply tests establish internal behavior, not answer quality or external tool outcomes. |
| Interruption | OpenAI response IDs fence stale bidi audio. Agent speech-start aborts active consultation/TTS, clears queued playback, and suppresses late answers and audio. | Protocol and generation-fencing regressions cover late events. Perceived barge-in latency remains provider-dependent. |
| Recovery | Terminal provider closure stops participation. Observed provider end or page closure stops realtime, clears health, flushes captions, releases the owned page, and permits unfinished page cleanup to be retried. | Recovery regressions cover natural end, external page close, and retry after close failure. Automatic realtime reconnect is not claimed. |
| Leave and cleanup | Leave flushes final captions, stops provider/audio sessions, requests the provider leave control, closes the owned page, and preserves resumable transcript history. Repeated leave/close is idempotent. | Deterministic lifecycle and production composition tests pass. Real provider departure and zero residual external resources remain acceptance gates. |
