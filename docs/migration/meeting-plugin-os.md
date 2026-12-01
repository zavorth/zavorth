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

Browser options per provider are `profileDirectory`, `executablePath`, `headless`, `guestName`, `autoJoin`, `navigationTimeoutMs`, and `joinTimeoutMs`. Persistent profiles default to `.zavorth/meeting/browser-profiles/<provider>` in the active workspace.

No realtime provider is selected implicitly. The bundled OpenAI bindings expose realtime voice as `openai`, streaming transcription as `openai-compatible-whisper` (alias `openai`), and PCM16 TTS as `openai-compatible-tts` (alias `openai`). Other Plugin OS providers can be selected when their binding metadata explicitly advertises the required realtime capability.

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

Provide `OPENAI_API_KEY` to the Zavorth agent process. `realtime.apiKey` exists for configuration already resolved from a secret store; do not hardcode keys. Provider-specific options can be placed under `realtime.providers.<canonical-provider-id>` to avoid collisions. Optional shared settings include `audioBridgeTimeoutMs` (1–60 seconds) and, for agent mode, `turnDebounceMs` (0–5 seconds). Realtime connection, model, voice, transcription, and TTS options remain provider-owned and validated at the adapter boundary.

Cloud audio processing is opt-in and occurs only for agent/bidi sessions after explicit provider selection. Credentials are not included in setup results, health, or transcripts. `transcribe` never requires these credentials.

## Readiness and acceptance

Installation readiness means the adapter, runtime, and Chromium executable are present. User readiness separately requires observed account/media/caption/realtime evidence for the selected mode. Use guided setup to open a retained sign-in page and inspect configuration.

Deterministic tests and a controlled Chromium PCM capture/injection check verify internal behavior only. They do not establish provider selectors, external captions, account admission, realtime credentials, or actual Meeting listen/speak/leave behavior. Complete those checks with configured accounts and real Meetings before declaring external acceptance.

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
