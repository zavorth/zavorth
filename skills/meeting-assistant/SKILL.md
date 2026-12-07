---
name: meeting-assistant
description: Chat-first live meeting participation, readiness checks, and real-time transcript synthesis via the canonical Meeting runtime.
---

# Meeting Assistant (Chat-First)

Use the canonical `meeting` tool (`MeetingControlTool`) whenever the user asks to join a live call, leave a meeting, check meeting status, or read/summarize a transcript.

## Natural Workflow
1. **Joining a call**: When the user shares a meeting URL (Google Meet, Zoom, Microsoft Teams, or Slack Huddles) or asks to join, call `meeting` with `action: "join"`, passing `meetingUrl` and the requested `mode` (`transcribe`, `assist`, `agent`, or `bidi`).
2. **Missing details**: If the user asks to join a meeting without providing a URL yet, ask concisely in natural language (or optionally present a clean, unforced `PrismUI` card via `zavorth_show_widget` only when interactive fields clearly help).
3. **Readiness / Login**: If a provider requires sign-in or setup, call `meeting` with `action: "setup"` or `action: "open_login"` and guide the user calmly.
4. **Transcripts & Summaries**: Use `meeting` with `action: "transcript"` and `action: "status"` to fetch real spoken lines, then synthesize decisions and action items cleanly in chat. Never fabricate transcript lines or attendees.
