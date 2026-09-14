# Provider Onboarding Runbook

How to make a model provider available to Zavorth — with the canonical runtime,
without touching code. Secrets live only in environment variables; Zavorth
stores references (`env:VAR_NAME`) in routes and receipts.

## 1. Built-in or OpenAI-compatible provider (no code)

1. Export the provider's API key variable (example names from the provider
   catalog): `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, ...
2. Choose the provider for the user selection:

   ```bash
   zavorth providers switch openrouter
   # or env: LLM_PROVIDER=openrouter ZAVORTH_MODEL_ID=openrouter/auto
   ```

3. Verify the canonical route resolved from that selection:

   ```bash
   zavorth doctor model-runtime
   # or a specific pin:
   zavorth doctor model-runtime --provider openrouter --model openrouter/auto
   ```

   Expected: `route:` shows provider/model/protocol/endpoint and
   `credential: env:OPENROUTER_API_KEY` (a NAME — never a value), plus
   capabilities with evidence. Exit code 0.
4. Optional certification path (AI Gateway): `POST /api/v1/providers/{provider}/certify`
   returns `canonicalRoute` — the same secret-free route.

## 2. Local provider, no credential

OpenAI-compatible local endpoints (Ollama, LM Studio, vLLM, Jan, llama.cpp) are
in the catalog with local endpoints and empty credential refs:

```bash
LLM_PROVIDER=ollama ZAVORTH_MODEL_ID=llama3.2 zavorth doctor model-runtime
```

The route shows `credential: (none)` and a local `http://127.0.0.1:...` endpoint.

## 3. Custom OpenAI-compatible endpoint (registered provider)

For a private OpenAI-compatible endpoint, register it (config/setup flow) with:

- `id` — unique provider id (lowercase)
- `baseUrl` — `http(s)` endpoint
- `apiKeyEnv` — env var NAME holding the key (the value never leaves the env)
- `defaultModel` — model id

The runtime treats it exactly like a catalog provider: late-bound route, its own
credential ref, per-provider circuit breaker, fallback only per policy.

## 4. Provider plugin (own client/protocol) — no core change

When a provider speaks a protocol that is not catalog-native, register through
the public seam from the plugin's bootstrap integration module
(`src/providers/plugin/ProviderPluginSeam.js`):

```ts
import { ProviderPluginSeam } from '../providers/plugin/ProviderPluginSeam.js';

ProviderPluginSeam.register({
  metadata: {
    id: 'acme-inference',
    label: 'Acme Inference',
    protocol: 'custom',              // or openai_compatible / claude_native / gemini_native / ollama_native
    baseUrl: 'https://api.acme.test/v1',
    credentialEnv: 'ACME_API_KEY',   // env NAME; null = local/no-credential
    defaultModel: 'acme/fast',
    capabilities: { tools: false, streaming: true }, // honored verbatim by route resolution
  },
  createProvider: ({ baseUrl, credentialEnv }) => new AcmeClient({ baseUrl, credentialEnv }),
});
```

Rules:

- The plugin owns its client/protocol; the runtime owns egress guard,
  emulation, retries, circuit policy and receipts.
- Capability declarations (including rejections — no tools, no streaming)
  appear verbatim in `zavorth doctor model-runtime` and route receipts.
- A plugin with `credentialEnv: null` resolves an empty credential ref;
  remote plugins must reference an env var name only.

## 5. Verification checklist (any provider)

```bash
zavorth doctor model-runtime --provider <id>            # route + capabilities + evidence, exit 0
zavorth doctor model-runtime --provider <id> --json     # machine-readable snapshot for CI smoke
```

Confirm: protocol matches the provider; credential shows as a ref or `(none)`;
capabilities match expectations; no key material appears in the JSON output.

On any red result, follow the printed `next step:` — troubleshooting in
[model-runtime-troubleshooting.md](model-runtime-troubleshooting.md).
