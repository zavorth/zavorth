# IRC Platform Plugin (`platform-irc`)

Native channel for open-standard IRC (Internet Relay Chat, RFC 2812) networks over TLS.

## Capabilities
- `platform.irc.status`: Validates server, nickname, and channel settings.
- `platform.irc.send`: Connects and dispatches `PRIVMSG` to channels or user nicks.

## Configuration
Set environment variables:
- `IRC_SERVER`: Hostname (e.g. `irc.libera.chat`, `irc.oftc.net`)
- `IRC_PORT`: Port (default `6697` TLS, or `6667` plaintext)
- `IRC_NICK`: Nickname (default `zavorth-bot`)
- `IRC_CHANNEL`: Default channel to join (e.g. `#zavorth`)
- `IRC_PASSWORD`: Optional server or NickServ password
