# Mnemos

Mnemos is the Zavorth memory service. It exposes semantic search, metadata scanning, and file indexing tools for configured vaults.

## Storage

```text
/app/data/vault      <- configured vault directory
/app/data/vector_db  <- persistent vector database
```

## Scopes

The vector database holds **one collection per scope**. A document indexed in
the collection of a scope is only visible to a read that names that scope, so
the vault never mixes the documents of two projects.

- `index_file` and `delete_memory` receive one `scope_id`: the scope the write
  belongs to.
- `search_memory` and `vault_status` receive `scope_ids`: the scopes the read
  may touch, most specific first (the session anchor, then the personal
  profile of the same profile).

The Zavorth core resolves those scopes and injects them with the call. The
model does not choose a scope, and the operator is never asked for one: a
request without a scope is refused instead of falling back to a global
collection.

## Supported Inputs

Text, code, HTML, and CSV files are read directly. Other formats require a configured extractor.

## Setup

### 1. Configure volumes

Mount each scan source as a dedicated volume.

### 2. Configure environment variables

Set the vault and database paths for the deployment.

### 3. Automatic boot

The service initializes indexes and starts serving configured tools.

## Notes

Each mounted folder is exposed inside the container as `/scan_volumes/0`, `/scan_volumes/1`, and so on. The vault folder is persistent and configurable, while the primary persistent vector memory lives in `/app/data/vector_db`.
