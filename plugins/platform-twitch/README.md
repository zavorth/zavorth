# Twitch Chat Platform Plugin (`platform-twitch`)

Native channel for Twitch stream chat bot interactions via Twitch IRC (`irc.chat.twitch.tv`).

## Capabilities
- `platform.twitch.status`: Verifies channel and OAuth token status.
- `platform.twitch.send`: Connects and dispatches chat messages and bot replies to stream channels.

## Configuration
Set environment variables:
- `TWITCH_CHANNEL`: Target Twitch streamer channel name (without `#`)
- `TWITCH_OAUTH_TOKEN`: Bot chat OAuth token (e.g. `oauth:xxxxxx`)
- `TWITCH_BOT_USERNAME`: Bot account username (default: `zavorth_bot`)
