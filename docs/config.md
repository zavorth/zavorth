# Zavorth Configuration Architecture

Zavorth adheres to a strict separation of concerns across configuration layers:

| Layer | File / Source | Contents & Responsibility |
|---|---|---|
| **Secrets** | `.env` | Strictly API keys, access tokens, and `ZAVORTH_HOME`. Never committed to git. |
| **Behavior** | `zavorth.yml` | Model defaults, provider fallbacks, voice settings, agent profile, channel enablement, and default delivery targets. |
| **Catalog** | Dynamic Discovery | Model capabilities, pricing, context windows, and available route IDs discovered at runtime. |

---

## 1. Secrets (`.env`)

The `.env` file contains strictly private credentials and system directory overrides. See `.env.example` for the canonical list.

Key variables:
- `GEMINI_API_KEY` (and `GEMINI_API_KEY_2..7` for key pooling)
- `OPENAI_API_KEY` (and `OPENAI_API_KEY_2..5`)
- `ANTHROPIC_API_KEY`
- `DEEPSEEK_API_KEY`
- `GROQ_API_KEY`
- `TELEGRAM_BOT_TOKEN`
- `DISCORD_BOT_TOKEN`
- `ZAVORTH_WEB_AUTH_TOKEN`

---

## 2. Behavioral Configuration (`zavorth.yml`)

The root `zavorth.yml` file is version-controlled and specifies all operational behaviors:

### `agent`
- `profile`: Operating profile (`core`, `ops`, `power-user`).
- `uiMode`: Interface rendering mode (`operational`, `chat`, `builder`).
- `language`: Interface language code (English by default: `en`).
- `ttsVoice`: Default text-to-speech voice.

### `providers`
- `default`: Default provider selection (`auto` for discovery-based ladder).
- `echoFallbackOrder`: Ordered list of providers for failover routing.
- `settings`: Custom provider definitions mapping to base URLs and secret keys.

### `channels`
- `defaultTargets`: Map of platform identifiers to default recipient/chat targets.
- Enablement flags for omnichannel gateways (`whatsapp`, `slack`, `signal`, `imessage`, `teams`, `email`).

---

## 3. Dynamic Catalog

Model IDs are discovered and negotiated through the dynamic catalog at runtime rather than hardcoded environment variables. Provider profiles expose their models via `/v1/models` and capability discovery adapters.
