# Microsoft Teams Meetings

First-party Microsoft Teams adapter for Zavorth Plugin OS. It registers the specialized `meeting` binding and uses the single canonical browser/session owner under `src/domain/meeting`.

## Capability

Invoke `meeting.teams-meetings.runtime` with one of these payloads:

- `{ "action": "setup", "setupAction": "status" }` reports installation and user-readiness checks without claiming unverified login or media access.
- `{ "action": "setup", "setupAction": "open-login" }` opens the persistent visible browser profile for guided sign-in.
- `{ "action": "setup", "setupAction": "test", "mode": "transcribe" }` checks provider access and browser readiness.
- `{ "action": "join", "url": "https://teams.microsoft.com/...", "transport": "chrome", "mode": "transcribe", "agentId": "main" }` joins after an in-call state is verified.
- `{ "action": "status", "sessionId": "..." }`, `{ "action": "transcript", "sessionId": "...", "sinceIndex": 0 }`, and `{ "action": "leave", "sessionId": "..." }` manage the owned session.

## Configuration

Optional plugin configuration keys are `profileDirectory`, `executablePath`, `headless`, `guestName`, `autoJoin`, `navigationTimeoutMs`, and `joinTimeoutMs`. Browser state defaults to `.zavorth/meeting/browser-profiles/teams-meetings` in the active workspace.

Realtime participation is opt-in. Set `realtime.provider` to `openai` and provide `OPENAI_API_KEY` to the Zavorth agent process; `realtime.apiKey` is also accepted when configuration is resolved from a secret store. Optional realtime keys are `model`, `voice`, `instructions`, `transcriptionModel`, `connectTimeoutMs`, and `audioBridgeTimeoutMs`. Never hardcode credentials or place account passwords in plugin configuration.

Transcribe mode consumes captions exposed by Teams; caption availability and admission depend on the meeting and account. Agent mode requests a response after each completed participant turn, while bidi mode enables automatic voice-activity responses. Both stream isolated remote PCM16 audio to the realtime provider and inject provider audio through a synthetic browser microphone. Joining fails closed if the provider session, remote capture, or output track cannot be verified. Installation and provider home-page navigation do not prove caption, realtime, or media readiness.

## Requirements

The normal Zavorth package includes the adapter and runtime. Playwright Chromium must also be present, or an existing Chromium executable must be configured. Missing browser binaries, sign-in, admission, microphone permission, and realtime configuration remain separate guided setup states.
