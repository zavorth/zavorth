# Mattermost Platform Plugin (`platform-mattermost`)

Native sovereign channel for Mattermost self-hosted team collaboration servers.

## Capabilities
- `platform.mattermost.status`: Check connectivity and readiness.
- `platform.mattermost.send`: Post messages and replies to channels or incoming webhooks.

## Configuration
Set environment variables:
- `MATTERMOST_URL`: Server base URL (e.g. `https://mattermost.internal.corp`)
- `MATTERMOST_BOT_TOKEN`: Bot personal access token for REST API v4
- `MATTERMOST_WEBHOOK_URL`: Optional incoming webhook URL for simple broadcast channels
