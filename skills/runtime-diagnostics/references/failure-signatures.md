# Failure Signatures

Match observed output exactly. Never name a cause the output does not show.

## Config and schema

- Validation output that names an exact key and line is authoritative: quote
  it verbatim in the report.
- A config that passes validation but still fails to start is a product
  defect, not an operator error: attach the startup stack from the log and
  report it as one.

## Vault and secret owners

- A degraded vault entry surfaces as an owner name plus a state: a missing
  source, an unreadable source, or a reference nothing consumes. Report "the
  vault entry named X, owned by channel Y, is unreadable" — never the value,
  an identifier taken from it, or any fragment.
- Channel authentication failures usually trace to the vault entry backing
  that channel's credential. Confirm the owner state before suspecting the
  platform.

## Channel account state

- Rejected or expired authentication shows per account: quote the account and
  the platform's rejection reason.
- Silence with healthy authentication: check pairing and allowlist state,
  then delivery logs for that channel only.

## Listeners and ports

- Address-in-use errors, a second listener on the configured port, or a port
  mismatch between service and config: inspect live listeners for that port
  with the host's read-only socket listing, and report what is listening with
  its process identity. Do not stop it.

## Crash loops

- In a crash loop, pull the most recent startup stack from the gateway log.
  When the config passes validation yet startup still dies, that is a product
  defect: attach the stack and report it as one.

## Correlation rule

Order findings by timestamp, then by boundary: config, vault, channel
account, listener, gateway process, client handshake. The first failure in
that causal order is the diagnosis; everything after it is a consequence.
