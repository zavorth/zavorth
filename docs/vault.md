# Encrypted User Credential Vault & Automated Site Sign-In

## 1. Overview & Architectural Doctrine

Zavorth provides an enterprise-grade, encrypted credential vault coupled with automated, governed site sign-in capabilities. Inspired by secure agent architectures and credential-isolated runtimes (e.g., hermes-agent and OpenClaw 2.0), the Zavorth Vault guarantees **zero raw credential leakage to LLM prompts, model context, conversational history, or system logs**.

### Secrecy Doctrine
1. **Opaque SecretRef Emission**: When credentials (logins, API keys, payment cards, TOTP secrets) are stored, the vault emits an opaque reference token (`ExternalAgentSecretRef/v1`).
2. **Redacted Views**: Tools and models inspect only masked projections (e.g. `maskedSecret: "********"`, `maskedSecret: "**** **** **** 1234"`, `maskedSecret: "sk-...1234"`).
3. **Direct DOM Injection**: During automated site sign-in, credentials bypass LLM text streams completely. The `SiteSignInService` resolves secrets in isolated memory and injects them directly into the browser DOM using Playwright page evaluation.
4. **Non-Secret Audit Receipts**: Every cryptographic operation (unlock, lock, store, read, TOTP generation, sign-in) persists an audit receipt in `.zavorth/receipts/vault-receipts.json` detailing timestamps, domain, actor, and outcome without recording sensitive material.

---

## 2. Cryptographic Foundation

- **Symmetric Encryption**: AES-256-GCM (`aes-256-gcm`) with unique 12-byte IVs per write operation and 16-byte authentication tags.
- **Key Derivation**: PBKDF2 with SHA-256 (`pbkdf2Sync`), 100,000 iterations, and a cryptographically secure 32-byte random salt per vault file.
- **Pure Node.js Runtime**: Built with `node:crypto`—zero external cryptographic dependencies or binary native addons.
- **Memory Purge**: Calling `vault.lock()` zeros out derived key memory buffers (`derivedKey.fill(0)`) and purges cached credentials.

---

## 3. RFC 6238 TOTP Engine (`TotpService`)

The vault includes a native RFC 6238 Time-Based One-Time Password engine:
- **Base32 Decoding**: Pure Node.js implementation without third-party dependencies.
- **Algorithms Supported**: HMAC-SHA1, HMAC-SHA256, HMAC-SHA512.
- **Customizable Parameters**: Standard 30-second window (configurable) and 6-to-8 digit codes.
- **Time Drift Tolerance**: Verification window allows clock skew validation.
- **Safe Evaluation**: Generated TOTP codes are returned ephemerally or injected directly during 2FA challenges without exposing the Base32 shared secret.

---

## 4. Double-Confirmation Security Gate

Certain high-risk assets—specifically payment cards (`kind: 'card'`) or any item flagged with `requiresDoubleConfirmation: true`—cannot be resolved or used without explicit operator confirmation:
- Attempting to resolve such a credential without `doubleConfirmationConfirmed: true` halts execution and records an `approval_required` audit receipt.
- Guarantees financial security and operator oversight on critical workflows.

---

## 5. Tool Specifications

### `vault_manage`
- **Surface**: `native-tool`
- **Risk Level**: `dangerous`
- **Capabilities**: `['credential', 'filesystem']`
- **Actions**:
  - `status`: Check whether the vault is locked or unlocked.
  - `unlock`: Unlock or initialize the vault using a master key.
  - `lock`: Lock the vault and purge keys from memory.
  - `list`: List credentials with domains, kinds, and opaque `SecretRefs` (passwords/keys masked).
  - `store`: Securely store a `login`, `api_key`, `card`, or `totp` credential.
  - `generate_totp`: Generate a 6-digit 2FA code for a stored item.
  - `delete`: Delete an item by ID.
  - `import`: Bulk import credentials from JSON, CSV, 1Password, or Bitwarden formats.

### `site_sign_in`
- **Surface**: `native-tool`
- **Risk Level**: `dangerous`
- **Capabilities**: `['credential', 'browser', 'network']`
- **Workflow**:
  1. Accepts `domain`, optional `url`, and opaque `secretRefId`.
  2. Resolves credentials internally within native memory.
  3. Navigates to the sign-in URL within the governed browser runtime.
  4. Automatically detects and fills username and password fields.
  5. Submits the authentication form.
  6. Detects subsequent 2FA/TOTP input challenges, generates the current TOTP token, and injects it.
  7. Captures an audit receipt and visual screenshot artifact without revealing raw credentials.

---

## 6. Storage Locations

- **Encrypted Vault Store**: `.zavorth/vault/vault.enc`
- **Audit Receipts Store**: `.zavorth/receipts/vault-receipts.json`
