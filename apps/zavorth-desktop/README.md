# Zavorth Desktop

**The native desktop shell for [Zavorth](../../README.md).** The same governed agent as the CLI and gateways, in a polished native window — chat with streaming tool output, approvals, memory, skills, channels, and settings, no terminal required. Available for **macOS, Windows, and Linux**.

<table>
<tr><td><b>Chat with the full agent</b></td><td>Streaming responses, live tool activity, and the same conversation history as every other Zavorth surface.</td></tr>
<tr><td><b>Approvals first</b></td><td>Sensitive actions pause for an explicit, timed approval with full context before anything runs.</td></tr>
<tr><td><b>Memory & skills</b></td><td>Inspect and manage memory, skills, channels, providers, and credentials from a real UI.</td></tr>
<tr><td><b>Settings & onboarding</b></td><td>First-run setup gets you to your first message in seconds: audience, provider, trust posture.</td></tr>
<tr><td><b>Stays current</b></td><td>Built-in update affordances keep the runtime and the app in place.</td></tr>
</table>

See [Zavorth Desktop and Setup](../../docs/zavorth-desktop-setup.md) for the full Setup → Desktop → chat flow.

---

## Install

### Zavorth Setup (recommended)

Start the **Setup** app: it installs, updates, or repairs the local runtime, then open **Zavorth Desktop**. On first run, choose an audience (**Personal** / **Developer** / **Business**), connect a provider, set the trust posture, then make a safe first ask.

Prefer the terminal? The CLI remains optional for operators:

```bash
zavorth setup
zavorth start
zavorth open
```

### Prebuilt installers

Installers are published via GitHub Releases (DMG + zip for macOS, NSIS + MSI for Windows, AppImage + deb + rpm for Linux).

---

## Development

Requires Node.js 22+ for desktop development (see `engines` in `package.json`). Install workspace deps from the repo root once, then run the dev server from this directory:

```bash
npm install          # from repo root
cd apps/zavorth-desktop
npm run dev          # Vite renderer (127.0.0.1:5174) + Electron
```

Other useful entry points (all defined in `package.json`):

```bash
npm run dev:fake-boot   # exercise the startup overlay with deterministic delays
npm run pack            # unpacked app under release/ (no installer)
npm run dist:mac        # DMG + zip
npm run dist:win        # NSIS + MSI
npm run dist:linux      # AppImage + deb + rpm
```

### How it works

The packaged app ships the Electron shell and a native React chat surface. On first launch it resolves a runnable backend and starts the native Zavorth runtime (Node.js) from the managed install layout.

The app has three boundaries:

- **Electron** resolves and validates a runnable backend, owns native
  filesystem/window capabilities, holds the runtime token in the main process,
  and exposes a narrow preload bridge. The renderer only sends local API
  paths; the main process injects the bearer token and blocks non-API or
  unsafe paths.
- **React** owns the Desktop routes, panes, interaction state, and transcript.
- **The Zavorth runtime** owns the work: sessions, tools, model calls,
  streaming, approvals, and receipts.

Backend resolution is an ordered ladder: the current source checkout during
development, a completed managed install, then the first-launch installer.
Candidates are probed before use; an existing interpreter alone is not enough.

The Electron orchestration entry point is `electron/main.ts`; pure resolution,
probe, hardening, and platform policies live in focused modules beside it. The
renderer is under `src/`, with shared atoms in `src/store` and transport/native
adapters in `src/lib`.

Before changing the app, read:

- [`AGENTS.md`](./AGENTS.md): architecture, state ownership, resolver/fallback,
  transport, performance, and testing rules.
- [`DESIGN.md`](./DESIGN.md): visual system, information architecture, motion,
  direct manipulation, and keyboard behavior.

### Verification

Run before opening a PR (lint may surface pre-existing warnings but must exit cleanly):

```bash
npm run fix
npm run typecheck
npm run lint
npm run test:ui
npm run test:desktop:platforms
```

Run `npm run test:desktop:all` for install, boot, update, packaging, or other
release-path changes.

### Troubleshooting

The runtime home defaults to `~/.zavorth` (override with the `ZAVORTH_HOME` env var). Managed Node.js lives under `%LOCALAPPDATA%\zavorth\node` on Windows and `$ZAVORTH_HOME/node/bin` on POSIX systems.

For boot failures, open the log folder from the app (the Desktop can reveal it after a failed start) and check the backend output first. For guided repair, re-run the **Setup** app or see [troubleshooting](../../docs/troubleshooting.md).

---

## License

MIT — see [LICENSE](../../LICENSE).
