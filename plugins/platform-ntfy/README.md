# ntfy Push Notification Platform Plugin (`platform-ntfy`)

Ultra-lightweight HTTP push notification channel for mobile, desktop, and watch alerts.

## Capabilities
- `platform.ntfy.status`: Reports configured topic and server endpoint.
- `platform.ntfy.publish`: Sends notifications with custom priority, title, tags, and action buttons.

## Configuration
Set environment variables:
- `NTFY_TOPIC`: Your private ntfy topic name (e.g. `zavorth-ops-alerts-92384`)
- `NTFY_URL`: Server URL (defaults to `https://ntfy.sh` or your self-hosted instance)
- `NTFY_TOKEN`: Optional auth token for protected ntfy topics
