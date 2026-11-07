# Zavorth CLI Command Reference

> **Living Documentation**: Automatically generated from canonical schemas (`bin/lib/cli-commands.json`). Do not edit directly.

Total cataloged CLI capabilities: **67**

## Quick Navigation

- [operations](#operations)
- [runtime](#runtime)
- [channels](#channels)
- [System Health & Diagnostics](#system-health-diagnostics)
- [Core & Lifecycle Commands](#core-lifecycle-commands)
- [Configuration & Onboarding](#configuration-onboarding)
- [security](#security)
- [ai](#ai)
- [tools](#tools)
- [plugins](#plugins)
- [skills](#skills)

## operations

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth actions` | - | List and execute governed actions and manage capability lifecycles | `--json` (boolean): Machine-readable output |
| `zavorth autonomy` | - | Manage quiet autonomy mode and background runs | `--json` (boolean): Machine-readable output |
| `zavorth background` | - | Control background tasks and scheduled tasks | `--json` (boolean): Machine-readable output |
| `zavorth board` | `taskboard` | Inspect task boards and operational kanban | `--json` (boolean): Machine-readable output |
| `zavorth commitments` | - | Inspect commitments ledger and active SLAs | `--json` (boolean): Machine-readable output |
| `zavorth cron` | - | Manage scheduled cron tasks and recurrence rules | `--json` (boolean): Machine-readable output |
| `zavorth daily` | - | Daily operational summary and agent telemetry | `--json` (boolean): Machine-readable output |
| `zavorth deploy` | - | Deploy 24/7 resident daemon on cloud or VPS hosts | `--json` (boolean): Machine-readable output |
| `zavorth goals` | - | Define, track, and execute autonomous agent goals | `--json` (boolean): Machine-readable output |
| `zavorth swarm` | - | Manage multi-agent swarm task distribution | `--json` (boolean): Machine-readable output |
| `zavorth tasks` | `task` | Manage and trigger automated task workloads | `--json` (boolean): Machine-readable output |
| `zavorth workflows` | `workflow` | Manage and trigger automated workflows and tasks | `--json` (boolean): Machine-readable output |

## runtime

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth atlas` | - | Explore capability atlas and catalog categorization | `--json` (boolean): Machine-readable output |
| `zavorth directory` | - | Inspect workspace directory structures and manifests | `--json` (boolean): Machine-readable output |
| `zavorth hooks` | - | Inspect and configure lifecycle event hooks | `--json` (boolean): Machine-readable output |
| `zavorth memory` | `layered-memory` | Inspect and manage layered cognitive memory store | `--json` (boolean): Machine-readable output |
| `zavorth mnemos` | - | Query and maintain persistent memory indexes | `--json` (boolean): Machine-readable output |
| `zavorth sessions` | - | Inspect active and historical conversation sessions | `--json` (boolean): Machine-readable output |

## channels

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth attach` | - | Attach terminal to an existing channel session with live ledger sync. | `--json` (boolean): Machine-readable output |
| `zavorth channels` | `channel` | Manage omnichannel gateways, surface readiness, and transport bridges. | `--json` (boolean): Machine-readable output<br>`--apply` (boolean): Apply configuration changes |
| `zavorth chat` | - | Start an interactive chat session using terminal as a native channel surface. | `--json` (boolean): Machine-readable output<br>`--quiet` (boolean): Suppress status messages and banners<br>`--session-id` (string): Attach or resume a specific session ID |
| `zavorth connect` | - | Connect external mailboxes, calendars, channels, and payment rails. | `--json` (boolean): Machine-readable output<br>`--host` (string): Host address<br>`--user` (string): Username or account ID<br>`--test` (boolean): Test connection immediately |
| `zavorth gateway` | - | Control gateway server and listener processes | `--json` (boolean): Machine-readable output |
| `zavorth message` | - | Send direct messages across registered channel gateways | `--json` (boolean): Machine-readable output |
| `zavorth webhooks` | - | Manage inbound webhook receiver configurations | `--json` (boolean): Machine-readable output |

## System Health & Diagnostics

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth backup` | - | Create and list system backup archives | `--json` (boolean): Machine-readable output |
| `zavorth certify` | - | Run system certification suites and contract audits | `--json` (boolean): Machine-readable output |
| `zavorth daemon` | - | Control background daemon processes and services | `--json` (boolean): Machine-readable output |
| `zavorth devices` | - | List and verify registered companion devices | `--json` (boolean): Machine-readable output |
| `zavorth dns` | - | Inspect network discovery and proxy status | `--json` (boolean): Machine-readable output |
| `zavorth doctor` | `doc` | Run automated health diagnostics and configuration checks. | `--json` (boolean): Output diagnostics in JSON format |
| `zavorth health` | - | Check health status across all runtime subsystems | `--json` (boolean): Machine-readable output |
| `zavorth host` | - | Inspect host environment and presence state | `--json` (boolean): Machine-readable output |
| `zavorth node` | - | Node host control and peer management | `--json` (boolean): Machine-readable output |
| `zavorth nodes` | - | List and inspect node cluster participants | `--json` (boolean): Machine-readable output |
| `zavorth proxy` | - | Proxy service status, capture, and debug | `--json` (boolean): Machine-readable output |
| `zavorth reset` | - | Reset local caches, transient state, and logs | `--json` (boolean): Machine-readable output |
| `zavorth satellite` | - | Satellite nodes management and telemetry | `--json` (boolean): Machine-readable output |
| `zavorth state` | - | Inspect and debug operational state stores | `--json` (boolean): Machine-readable output |
| `zavorth status` | `st`, `ready` | Display overall health and operational readiness across all subsystems. | `--json` (boolean): Output status in JSON format |
| `zavorth system` | - | Overall system diagnostic overview | `--json` (boolean): Machine-readable output |
| `zavorth uninstall` | - | Cleanly uninstall and de-register services | `--json` (boolean): Machine-readable output |

## Core & Lifecycle Commands

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth commands` | `cmd`, `catalog` | Export machine-readable command schemas, flags, and categories. | `--json` (boolean): Output command catalog in machine-readable JSON schema format |
| `zavorth completions` | `completion` | Generate and install shell auto-completion scripts for bash, zsh, and fish. | `--json` (boolean): Output completion script as JSON<br>`--install` (boolean): Install completions into shell profile<br>`--yes` (boolean): Confirm installation without prompting |
| `zavorth desktop` | - | Launch Zavorth Desktop application. | None |
| `zavorth docs` | - | Generate and serve system documentation | `--json` (boolean): Machine-readable output |
| `zavorth help` | `--help`, `-h` | Display unified help and flag descriptions for Zavorth commands. | `--json` (boolean): Output help in JSON format |
| `zavorth locale` | `i18n`, `localization` | Inspect and configure system and user locale preferences. | `--json` (boolean): Machine-readable output<br>`--set` (string): Set preferred locale<br>`--user` (string): Target user ID |
| `zavorth self-update` | - | Resilient standalone binary self-update via release feed with atomic rollback. | `--check` (boolean): Check for updates without downloading or installing<br>`--force` (boolean): Force reinstall current or older release<br>`--channel` (string): Release channel (stable | beta) |
| `zavorth skin` | `theme`, `skins` | List, inspect, and apply terminal UI skins and themes. | `--json` (boolean): Machine-readable output |
| `zavorth version` | `--version`, `-v` | Display current Zavorth version and architecture status. | `--json` (boolean): Output version in JSON format |

## Configuration & Onboarding

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth config` | - | View and manage system configuration keys | `--json` (boolean): Machine-readable output |
| `zavorth setup` | `init` | Launch Zavorth First Light guided onboarding wizard. | `--json` (boolean): Machine-readable output<br>`--apply` (boolean): Apply changes immediately<br>`--dry-run` (boolean): Preview changes without saving<br>`--interactive` (boolean): Run interactive wizard |

## security

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth exec-policy` | - | Inspect and configure command execution policies | `--json` (boolean): Machine-readable output |
| `zavorth pairing` | - | Manage device and client authentication pairing | `--json` (boolean): Machine-readable output |
| `zavorth qr` | - | Render QR code for mobile client connection pairing | `--json` (boolean): Machine-readable output |
| `zavorth sandbox` | - | Manage isolated sandboxed execution environments | `--json` (boolean): Machine-readable output |
| `zavorth secrets` | - | Inspect secret storage status and rotation metadata | `--json` (boolean): Machine-readable output |

## ai

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth infer` | - | Run direct inference test queries against configured providers | `--json` (boolean): Machine-readable output |
| `zavorth learn` | - | Guided knowledge learning workflow | `--json` (boolean): Machine-readable output |
| `zavorth package` | `pkg` | Search, install, publish, verify and configure packages from one catalog. | `--manifest` (string): Path to the package manifest JSON<br>`--set` (array): Apply a setting (key=value, repeatable)<br>`--kind` (string): Package kind for install/publish/verify (skill, capability, provider, channel)<br>`--dir` (string): Directory to install provider packages from<br>`--json` (boolean): Emit machine-readable JSON (search) |
| `zavorth providers` | `provider` | Manage model providers, catalogs, probes, live validation, and diagnostic interview. | `--json` (boolean): Machine-readable output<br>`--provider` (string): Provider identifier<br>`--model` (string): Model name or ID<br>`--key` (string): API Key for provider registration<br>`--base-url` (string): Base URL for custom provider endpoints<br>`--interview` (boolean): Run adaptive diagnostic interview<br>`--doctor` (boolean): Check readiness and resume diagnostics |
| `zavorth xai` | - | Inspect explainability logs and model decision traces | `--json` (boolean): Machine-readable output |

## tools

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth mcp` | - | Manage Model Context Protocol servers and client tool bridges | `--json` (boolean): Machine-readable output |
| `zavorth tools` | - | Inspect available runtime tools and capabilities | `--json` (boolean): Machine-readable output |

## plugins

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth plugins` | `plugin` | Manage, install, develop, and verify plugins | `--json` (boolean): Machine-readable output |

## skills

| Command | Aliases | Description | Flags |
| :--- | :--- | :--- | :--- |
| `zavorth skills` | `skill` | Discover, install, verify, and execute skills | `--json` (boolean): Machine-readable output |

