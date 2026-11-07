# DingTalk Platform Plugin (`platform-dingtalk`)

Native channel for DingTalk group bot webhooks.

## Capabilities
- `platform.dingtalk.status`: Verifies webhook configuration.
- `platform.dingtalk.send`: Sends text notifications and mentions to DingTalk groups.

## Configuration
Set environment variables:
- `DINGTALK_WEBHOOK_URL`: Group bot incoming webhook URL.
- `DINGTALK_SECRET`: Optional HMAC-SHA256 signature secret for security.
