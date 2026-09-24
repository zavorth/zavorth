# Zavorth Bundled Plugin Catalog (v1)

`zavorth-curated.json` is the canonical catalog of **official, first-party**
plugins and skills. It is bundled inside the repository, reviewable in PRs,
and pinned (version + hash) per entry.

## Schema (zavorth.plugin-catalog.v1)

```jsonc
{
  "schemaVersion": "zavorth.plugin-catalog.v1",
  "entries": [
    {
      "id": "sales-pack",                 // stable key, kebab-case
      "name": "Zavorth Sales Amplifier",  // display name
      "version": "1.0.0",                 // semver pin
      "summary": "…",                     // one line, user-facing
      "category": "sales",
      "tags": ["sales", "voice"],
      "tier": "first-party",              // only first-party is bundled here
      "source": "skill-library/native/sales-pack", // repo-relative or absolute
      "hash": "sha256:local"              // content hash (local = bundled code)
    }
  ]
}
```

Rules:
- Entries are added/updated only via reviewed PRs. Presence in this file is
  the trust signal.
- Repo-relative `source` paths are resolved against the project root by the
  installer (`PluginInstallService.resolveEntrySource`) so the pipeline scores
  them as local. Absolute/URI sources pass through unchanged.
- If an entry must be removed, delete it; already-installed copies are not
  affected.

## Consuming

- CLI: `zavorth plugin native-catalog [list [query] | show <id> | preview <id> | install <id> --consent]`
  (alias `ncat`). `install` runs through the governed pipeline
  (`SkillInstallPipelineService`); consent never bypasses trust — a blocked
  decision produces a durable receipt explaining why.
- Programmatic: `PluginCatalogService` (read/query), `PluginInstallService`
  (preview/install, telemetry `catalog-apply` per attempt).
- Agent surface: `PluginOsAgentSurfaceService` merges these entries into the
  first-party block shown to agents.

## Legacy catalog

`config/plugin-marketplace-curated.json` (third-party/community entries) is
**deprecated** as a source of official entries. It still loads for entries
unique to it (bundled v1 wins on id conflicts), but no new entries should be
added there; migrate into this file instead.
