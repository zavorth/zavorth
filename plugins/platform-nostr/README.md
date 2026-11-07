# Nostr Platform Plugin (`platform-nostr`)

Native sovereign channel for decentralized Nostr protocol relays.

## Capabilities
- `platform.nostr.status`: Checks cryptographic key readiness and relay connectivity.
- `platform.nostr.publish`: Broadcasts signed Nostr events (Kind 1 notes, Kind 4 encrypted direct messages).

## Configuration
Set environment variables:
- `NOSTR_PRIVATE_KEY` or `NOSTR_NSEC`: Agent's private key (hex or nsec).
- `NOSTR_RELAYS`: Comma-separated WebSocket relays (e.g. `wss://relay.damus.io,wss://nos.lol,wss://relay.primal.net`).
