# SimpleX Chat Platform Plugin (`platform-simplex`)

Sovereign metadata-free private messaging channel over the SimpleX Chat protocol.

## Capabilities
- `platform.simplex.status`: Checks SimpleX daemon bridge readiness.
- `platform.simplex.send`: Sends end-to-end encrypted messages without user IDs.

## Configuration
Set environment variables:
- `SIMPLEX_CLI_URL`: Local bridge daemon HTTP endpoint (default: `http://127.0.0.1:5225`).
- `SIMPLEX_TOKEN`: Optional auth token for the local SimpleX daemon.
- `SIMPLEX_ACTIVE_CONTACT`: Default target contact address or conversation handle.
