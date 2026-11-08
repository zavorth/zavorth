---
{
  "schemaVersion": 1,
  "agent":
    {
      "id": "incident-response",
      "name": "Incident Response",
      "description": "Triages incidents and prepares response updates.",
      "identity": { "name": "Incident Response", "emoji": "siren" },
    },
  "metadata": { "zavorth.config": "profiles/incident-response.zavorth.yml" },
  "workspace":
    {
      "bootstrapFiles":
        {
          "SOUL.md": { "source": "workspace/SOUL.md" },
          "HEARTBEAT.md": { "source": "workspace/HEARTBEAT.md" },
        },
    },
  "packages":
    [
      { "kind": "skill", "source": "zavorthhub", "ref": "incident-triage", "version": "1.0.0" },
      {
        "kind": "plugin",
        "source": "zavorthhub",
        "ref": "@zavorth/plugin-pager-duty",
        "version": "2.4.0",
      },
    ],
  "mcpServers":
    {
      "statuspage":
        {
          "command": "npx",
          "args": ["--yes", "@acme/statuspage-mcp@1.0.0"],
          "env": { "STATUSPAGE_TOKEN": "${STATUSPAGE_TOKEN}" },
        },
    },
  "cronJobs":
    [
      {
        "id": "heartbeat-summary",
        "name": "Incident heartbeat summary",
        "schedule": { "cron": "0 * * * *", "timezone": "UTC" },
        "session": "isolated",
        "message": "Review active incidents and prepare a concise status summary.",
        "delivery": { "mode": "announce", "channel": "last" },
      },
    ],
}
---
