# Known limitations

Honest product limitations for Zavorth 2.x local-first runtime.

## Runtime / product

- **Live LLM chat** requires configured providers; offline home/help/doctor do not invent answers.
- **Channels** (Telegram, Discord, etc.) need operator credentials; factory presence ≠ live send.
- **Channel tiers:** T0 control surfaces; T1 Telegram/Discord/Slack/WhatsApp Cloud (production only when live-certified); T2 Baileys/Signal/iMessage experimental; T3 long-tail catalog-only.
- **WhatsApp Baileys:** process isolation under `scripts/whatsapp-bridge` + `WhatsAppBridgeSupervisorService`. Install deps only there (`npm install` in that folder). Core uses `WHATSAPP_BRIDGE_URL`; never bundles Baileys in root `package.json`.
- **Learning:** `governed` (default for professional/enterprise) keeps candidates for review; `autonomous` (personal preset or `ZAVORTH_LEARNING_MODE=autonomous`) writes green preferences and yellow skill drafts with receipts. Skill-library install never silent.
- **Scale-to-zero & Resident execution (Phase 14):** In-process channel gateways support scale-to-zero idle mode. For 24/7 host execution, `zavorth deploy resident --provider vps|fly|render` generates certified playbooks and runtime status (`live-resident | local | hibernated | not-installed`). Ingress webhook wake-on-demand (`ChannelWakeOnDemandService`) resumes hibernated backends and durably persists tasks in `wake-pending-queue.jsonl` if resume is delayed. Physical 24h VPS soak requires external cloud infrastructure credentials; offline environments remain in verified `dry-run` state.
- **Transaction Plane & Disposable Cards (Phase 14 & 15):** The Transaction Plane operates strictly fail-closed with `llmDirectExecutionAllowed: false`. The certified `PaymentConnector` default operates in `paper` mode with auditable ledger receipts. Live monetary execution requires explicit opt-in, symbolic cap ($5.00 limit), and exact owner confirmation phrase. Disposable virtual cards are bounded under Sentinel grant caps; issuance and checkout abort immediately with audit receipts if session context is `TAINTED` or merchant domain is outside persona egress whitelist.
- **Sentinel Security Harness (Phase 13):** Sentinel daemon runs isolated out-of-process with cryptographic IPC handshake. Egress proxy enforces persona domain whitelisting, while surrogate tokens (`zavorth-surrogate:*`) prevent credentials from reaching the agent prompt. Context taint tracking intercepts prompt injection attempts and locks destructive tools until an explicit operator lease is issued.
- **SalesPack Commercial Desk (Phase 15):** Default production mode is `local` (or `cloud-api`), removing `demo` mode from production paths. Pack is installable as the `sales-pack` skill with commercial presets (`sales`, `support`, `recovery`, `crm`, `supervisor`).
- **Desktop installers / signing** are ops/distribution concerns; npm package mode is the default verified path.
- **Retention R2** (day-1 return) is calendar-gated and is not auto-passed by day-0 sessions.
- **Browser preview / design-system** gates may soft-skip when Vite-only paths apply.

## Security

- Classic Control mutations require loopback auth / mutation token; remote exposure is out of default local posture.
- Secret scanning and supply-chain guards block CI; they do not replace human review of new dependencies.

## Testing honesty

- Hermetic dogfood expands ~110 missions to pass / fail / **blocked**.
- Blocked means “needs interactive, live, or calendar input” — not a silent pass.
- **Agent smartness (hermetic)** (`npm run agent:smartness:check`) is a unit scoreboard (tool classify, memory honesty, structured recovery). It is **not** a live LLM IQ leaderboard.
- **Live agent IQ** requires provider credentials (e.g. `GEMINI_API_KEY`) and an explicit opt-in: `npm run agent:smartness:live` with `ZAVORTH_LIVE_SMARTNESS=1` (or `--live`). Without credentials, live missions stay **blocked** — never a silent pass. The tool `zavorth_agent_eval` marks `simulated: true` / `liveLlmEval: false` on public responses.

## Docs drift

If a gate and a prose claim disagree, trust the gate output and update the doc.
