# Nextcloud Talk Platform Plugin (`platform-nextcloud`)

Native channel for Nextcloud Talk self-hosted private communication.

## Capabilities
- `platform.nextcloud.status`: Checks Nextcloud URL, user, and app password configuration.
- `platform.nextcloud.send`: Posts messages to Nextcloud Talk rooms via OCS Spreed API.

## Configuration
Set environment variables:
- `NEXTCLOUD_URL`: Nextcloud server instance URL (e.g. `https://cloud.example.com`)
- `NEXTCLOUD_USER`: Nextcloud username
- `NEXTCLOUD_PASSWORD`: App password generated in Nextcloud Security settings
- `NEXTCLOUD_ROOM_TOKEN`: Default room or conversation token
