# Synology Chat Platform Plugin (`platform-synology`)

Native channel for Synology Chat running on on-premises Synology NAS appliances.

## Capabilities
- `platform.synology.status`: Verifies webhook URL readiness.
- `platform.synology.send`: Sends text notifications and user tags via incoming webhook.

## Configuration
Set environment variables:
- `SYNOLOGY_CHAT_WEBHOOK_URL`: Incoming webhook URL generated inside Synology Chat integration panel.
