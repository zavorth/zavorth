# Home Assistant Platform Plugin (`platform-homeassistant`)

Sovereign IoT and smart home notification and webhook integration.

## Capabilities
- `platform.homeassistant.status`: Checks instance reachability and token configuration.
- `platform.homeassistant.notify`: Dispatches notifications (`persistent_notification/create` or custom notification services) and triggers entity services.

## Configuration
Set environment variables:
- `HOMEASSISTANT_URL`: Base URL of Home Assistant (e.g. `http://homeassistant.local:8123` or `https://ha.mydomain.org`)
- `HOMEASSISTANT_TOKEN`: Long-Lived Access Token generated from Home Assistant profile.
