# Tencent Yuanbao Platform Plugin (`platform-yuanbao`)

Native channel for Tencent Yuanbao IM bot messaging with HMAC-SHA256 signature authentication.

## Capabilities
- `platform.yuanbao.status`: Validates App ID and App Secret configuration.
- `platform.yuanbao.send`: Dispatches direct messages and group chats via Yuanbao IM API.

## Configuration
Set environment variables:
- `YUANBAO_APP_ID`: Yuanbao Bot Application ID
- `YUANBAO_APP_SECRET`: HMAC signing secret
- `YUANBAO_API_DOMAIN`: Optional custom API endpoint (default: `https://api.yuanbao.tencent.com`)
