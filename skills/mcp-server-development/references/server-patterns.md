# Server Patterns, Validation, and the Quality Bar

Depth for `mcp-server-development`. Three starting shapes, the validation
toolbox, and the bar a server must clear before `zavorth package`.

## API wrapper pattern

First slice: one fetch-by-id, one search or list, an optional health check.

- Read the token from an environment variable inside the helper, so a
  missing credential fails fast and never ships inside code.
- Centralize every upstream request in one helper; tools never build
  clients themselves.
- Normalize upstream payloads before returning: strip unstable fields,
  sort lists, and shape every response as JSON-safe data.
- Map upstream failures to a short message naming the failing operation and
  the next useful step; never forward a raw error dump.
- When the upstream uses OAuth, complete the grant with the client's auth
  flow (or the corresponding option in your tooling), keep refresh material
  in the environment or a secret store, and re-run the flow when tokens go
  stale. Never bake tokens into the module.

## Read-only database pattern

First slice: list the tables, describe one table, run one constrained read.

- Open the database read-only and reject anything that is not a SELECT in
  early versions.
- Cap rows on every query, and return rows with their column names so
  callers can interpret them without a second lookup.
- Validate identifiers before they reach the query text; never splice user
  input into SQL.
- Take the connection path from an environment variable so tests can point
  at a disposable copy of the data.

## File-processing pattern

First slice: inspect one file, search within a set of files, extract
deterministic metadata.

- Take explicit paths; check for missing files and encoding failures
  before reading.
- Cap preview lengths and hit counts, and state both caps in the tool
  description.
- Keep operations deterministic; do not shell out to other programs unless
  a specific external tool is genuinely required.

## Validation toolbox

- Local exercise: start the server with the SDK's dev runner (the
  corresponding command in its docs) or any standard MCP client.
- Call syntaxes vary by client: flat `key=value` pairs, function-style
  `tool(a, b)`, or one JSON payload. Use the JSON form for machine-readable
  diffs. Address a tool as `server.tool`, by the server's URL, or over
  stdio by launching the server command.
- Transport check: when the server will be reached over HTTP rather than
  stdio, exercise the HTTP endpoint locally first — same list, same calls —
  before wiring it anywhere.
- Long-lived serving: when the server runs as a persistent process, manage
  it through its lifecycle operations (start, status, stop, restart), and
  check status after every transition and after any credential change.
- Credential rotation: after rotating credentials, re-run one call per
  tool before trusting the surface again.

## Quality bar

A server clears the bar when all of the following hold:

- the module imports cleanly, with no side effects at import time;
- the tool list matches the designed surface exactly, nothing extra or
  missing;
- every tool answered at least one real call locally;
- the same calls succeed through `zavorth mcp serve`;
- required environment variables are documented next to the package;
- the surface is small enough to understand without guessing.

## Troubleshooting

| Symptom | Usual cause | First check |
| --- | --- | --- |
| module will not import | side effects or a missing dependency at import time | import the module in a bare interpreter |
| tool lists but the call fails | name drift, a missing required argument, or a non-serializable return | call the tool with JSON output and read the error text |
| call hangs and times out | upstream latency with no client timeout | set an explicit client timeout and shrink the request |
| passes locally, fails through `zavorth mcp serve` | the serving environment misses a variable or dependency | compare environment variables between the two contexts |
