# ADR-043: Canonical Meeting adapters use Plugin OS and isolated browser audio

- **Status:** Accepted for production composition; external Meeting acceptance remains open
- **Date:** 2026-11-28
- **Scope:** Google Meet, Zoom Meetings, Microsoft Teams, Slack Huddles, canonical transcription, realtime participation, and Desktop guided setup

## Context

Cockpit owns mature Meeting behavior but is frozen. Reusing its production browser, media, or realtime runtime would keep the new agent dependent on the legacy host. A second loader or renderer-only implementation would fragment session ownership and could claim readiness without proving provider behavior.

Realtime participation needs two independent audio paths: remote attendee audio to the model and model audio back to the Meeting provider. Mixing either path with a physical microphone or system loopback can create echo and makes isolation difficult to verify.

## Decision

1. Plugin OS is the only adapter host. Each provider registers the specialized `meeting` binding and its existing natural-language capability against one workspace-owned `CanonicalMeetingBrowserRuntime`.
2. The agent owns browser contexts, admission, captions, session aliases/correlation, transcripts, guided setup, final capture, leave, and cleanup. Cockpit remains reference-only and unchanged.
3. Transcribe mode uses provider captions without requesting microphone access or realtime cloud credentials. Agent mode routes streaming STT through canonical-agent reasoning and then PCM16 TTS; bidi mode selects a realtime voice provider with automatic server voice-activity responses. Each mode requires explicit provider selection.
4. Realtime voice, streaming transcription, and in-memory PCM16 speech providers remain separate Plugin OS bindings discovered by capability metadata. The initially shipped OpenAI adapters use fixed official endpoints; no AI provider is a canonical Meeting default. Meeting audio is untrusted input, canonical-agent tool exposure follows the configured Meeting policy, and cancellation suppresses late replies.
5. `CanonicalMeetingBrowserAudioBridge` captures remote RTC/media sources in the page and injects a cloned synthetic microphone track. The two paths never include the physical microphone. Synthetic clones have explicit ownership and are stopped during cleanup or failed acquisition. Input, output, and provider queues are bounded; capture, attachment, and playback recheck page authority after asynchronous work; response generation and interruption fencing prevent stale playback; and agent/bidi joins fail closed when any path cannot be verified.
6. Installation, account access, captions, microphone permission, realtime configuration, and verified realtime behavior remain separate setup states. Navigation alone does not mark transcription or realtime ready. Provider-specific unresolved prompts fail closed; Slack's preview devices are made safe before Join. Slack sessions bind the requested channel and workspace only after owning prejoin, reject pre-existing active calls and cross-channel navigation, and revalidate authority after asynchronous probes and delayed Leave confirmation. Provider end, external page close, explicit leave, and runtime close share final caption, participation, page-release, and cleanup-retry ownership.

## Alternatives considered

- **Import Cockpit realtime modules into production:** rejected because it preserves the forbidden runtime dependency.
- **Use native virtual audio devices as the first canonical bridge:** deferred; browser-owned tracks provide a smaller, cross-platform isolation boundary without OS device setup. Native backends can be added later behind the same participation contract.
- **Default to a cloud realtime provider:** rejected. Transcribe remains local/browser-driven, and cloud audio processing starts only after explicit provider configuration and an agent/bidi join.
- **Treat protocol fakes or controlled browser audio as external acceptance:** rejected. They establish deterministic logic and media mechanics only.

## Consequences

- All four adapters and the canonical host ship in the normal package through the existing Plugin OS bootstrap.
- Agent/bidi behavior has a production implementation rather than a permanent unconfigured placeholder. OpenAI is only the initially shipped voice/STT/TTS binding set; alternative Plugin OS providers do not change Meeting session or canonical-agent ownership.
- Provider-caption attribution is preserved where the DOM exposes it, including Google Meet's leading speaker line. Mixed remote realtime audio remains labelled `Meeting audio`; no diarization claim is introduced.
- Physical microphone capture and native loopback are not required by this bridge. Provider-specific browser behavior can still reject or alter tracks, so external acceptance is mandatory.
- Real account login, admission, captions, media permission, provider credentials, and actual Meeting audio remain environment-dependent gates. No external join/listen/speak/transcribe/leave claim is made without them.
