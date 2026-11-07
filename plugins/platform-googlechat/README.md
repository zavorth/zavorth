# Google Chat Platform Plugin (`platform-googlechat`)

Native sovereign channel for Google Chat / Google Workspace Spaces.

## Capabilities
- `platform.googlechat.status`: Verifies readiness without exposing keys.
- `platform.googlechat.send`: Sends outbound messages, cards, and threaded replies.

## Configuration
Set environment variables:
- `GOOGLE_CHAT_WEBHOOK_URL`: Space incoming webhook URL (e.g. `https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...`)
- `GOOGLE_CHAT_TOKEN`: Optional bot OAuth2 or service account token for advanced interactive spaces.
