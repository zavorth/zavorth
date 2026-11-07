# BlueBubbles Platform Plugin (`platform-bluebubbles`)

Native bridge channel for Apple iMessage and SMS via self-hosted BlueBubbles Server.

## Capabilities
- `platform.bluebubbles.status`: Verifies connection to the BlueBubbles server.
- `platform.bluebubbles.send`: Dispatches iMessage and SMS texts to contacts, phone numbers, and chat GUIDs.

## Configuration
Set environment variables:
- `BLUEBUBBLES_URL`: Base URL of your BlueBubbles server (e.g. `http://mac-mini.local:1234` or cloud tunnel)
- `BLUEBUBBLES_PASSWORD`: Server password configured in BlueBubbles settings
