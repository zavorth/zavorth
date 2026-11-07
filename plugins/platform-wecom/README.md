# WeCom Platform Plugin (`platform-wecom`)

Native channel for WeCom (WeChat Work) group bot webhooks.

## Capabilities
- `platform.wecom.status`: Validates webhook readiness.
- `platform.wecom.send`: Sends text notifications, mentions, and markdown cards.

## Configuration
Set environment variables:
- `WECOM_WEBHOOK_URL`: Group bot webhook URL (e.g. `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...`)
