# Zavorth User Guide

Welcome to **Zavorth** — the sovereign, local-first AI agent runtime designed for high autonomy, privacy, and engineering excellence.

---

## 1. Quickstart (Standalone Binary)

Zavorth distributes as a self-contained standalone binary with zero external runtime dependencies.

### Windows
Run from Command Prompt or PowerShell:
```cmd
.\dist-standalone\zavorth.cmd --help
```
Or invoke the standalone binary directly:
```cmd
.\dist-standalone\zavorth.exe --help
```

### macOS & Linux
```sh
./dist-standalone/zavorth --help
```

---

## 2. Configuring AI Providers

Zavorth is 100% provider-agnostic and connects to major cloud APIs, local inference servers, or aggregators.

### Check Current Status
```bash
zavorth setup status
```

### Generate Key Template
Generate your local secrets file with recommended provider keys:
```bash
zavorth setup interactive
```
This creates or updates `~/.zavorth/setup.local.env`. Simply open the file and paste your API key(s) (e.g. `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`).

---

## 3. Diagnosing Runtime Health

Evaluate your provider posture, multimodal readiness, and system health with a clean diagnostic view:
```bash
zavorth doctor
```

Options:
- `zavorth doctor --verbose`: Displays extended diagnostics and full catalog counts.
- `zavorth doctor --json`: Emits machine-readable JSON for automated health checks.

---

## 4. Launching the Native Desktop UI

Launch the official Electron desktop application directly from the CLI:
```bash
zavorth desktop
```

Flags:
- `--dev`: Launch connected to the local development renderer.
- `--dry-run`: Validate executable paths and existence without spawning the process.

---

## 5. Resilient Auto-Update

Keep your standalone installation current with cryptographically verified, zero-downtime updates:

### Check for Updates
```bash
zavorth self-update --check
```

### Execute Atomic Update
```bash
zavorth self-update
```

**Safety Guarantees**:
- **SHA256 Digest Verification**: Every update payload is checked against the release manifest before replacement.
- **Atomic Swap (Win32 & POSIX)**: Running binaries are safely replaced via atomic rename mechanisms.
- **Instant Rollback**: If the new binary fails its post-flight health check, the previous release is restored automatically.
