# Feishu / Lark Platform Plugin (`platform-feishu`)

Native sovereign channel for Feishu / Lark enterprise collaboration.

## Capabilities
- `platform.feishu.status`: Checks application credentials readiness.
- `platform.feishu.send`: Sends text messages or rich cards to chat groups and users.

## Configuration
Set environment variables:
- `FEISHU_APP_ID`: Open Platform App ID (e.g. `cli_a1b2c3d4e5`)
- `FEISHU_APP_SECRET`: App secret for internal tenant token exchange
- `FEISHU_WEBHOOK_URL`: Optional custom group bot webhook
