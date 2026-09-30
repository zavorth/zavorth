---
name: mcp-server-development
description: Turn an API into a governed, validated MCP tool surface for Zavorth.
version: 1.0.0
---

# MCP Server Development

Turn an API, database, or file workflow into a small set of governed MCP
tools, prove every tool with a real call, and expose the surface to Zavorth
through `zavorth mcp serve`. Tools come first; resources and prompts are
added only when a caller clearly benefits. A server is publishable only
after it passes the quality bar, is packaged with `zavorth package`, and
lands in the vault.

## When to Use

- Wrap an external API, database, CLI, or file-processing workflow as MCP
  tools for Zavorth.
- Harden a rough prototype into a governed, publishable surface.
- Shrink a sprawling tool list to a named, reviewable set.
- Diagnose a server whose tools list fine but fail on real calls.

## Prerequisites

- Python 3.10+ with an MCP server SDK installed (the official Python SDK
  ships server helpers and a local dev runner).
- Upstream credentials available as environment variables, never in code.
- One clean module for the server plus its dependency manifest.
- A standard MCP client or inspector to exercise the server locally.

## How to Run

1. Scope the first slice: the 1-3 operations that answer real questions.
2. Design the surface: verb names, typed parameters, governance marks.
3. Implement the module with tools first.
4. Validate locally: import, list, call every tool with real arguments.
5. Serve through `zavorth mcp serve` and repeat the calls from Zavorth.
6. Package with `zavorth package` once the quality bar passes.

## Quick Reference

- Tools for actions; resources for stable documents; prompts for reusable
  instruction templates.
- Strong names: `fetch_customer`, `search_invoices`, `describe_table`.
  Weak names: `run`, `process`, `handle`.
- Auth lives in environment variables; secrets never appear in code,
  docstrings, or error text.
- Cap every result and state the cap in the tool description.
- Every tool answers at least one real call before publish — locally, then
  through `zavorth mcp serve`.
- Read-only by default; a mutating tool needs an explicit confirmation path.
- Return structured, JSON-safe values; turn upstream errors into short,
  actionable text.

## Procedure

1. Survey the upstream system. List candidate operations with their auth
   model and data shapes; keep the 1-3 that serve the user's most frequent
   questions. Done when: each shortlist entry names the operation, its
   auth, and its purpose in one line.
2. Fix the surface. Give every tool a verb-plus-noun name, a one-sentence
   description, and explicit typed parameters; reject vague names now, not
   in review. Done when: the whole surface fits on one screen with no
   vague names.
3. Set the governance marks. Annotate each tool as read-only or mutating,
   name the environment variables it reads, fix result caps and timeouts,
   and decide the error text callers will see. Done when: every tool
   carries all four annotations.
4. Implement tools first. Build the module around one server object,
   centralize upstream requests in a single helper, normalize inconsistent
   upstream payloads before returning them, and keep import time free of
   side effects. A minimal shape:

   ```python
   import os
   import httpx
   from mcp.server.fastmcp import FastMCP

   mcp = FastMCP("billing-lookup")

   MAX_ROWS = 50


   def _client() -> httpx.Client:
       token = os.environ["BILLING_API_TOKEN"]  # fail fast when unset
       return httpx.Client(
           base_url=os.environ.get(
               "BILLING_API_BASE", "https://api.example.internal"
           ),
           headers={"Authorization": f"Bearer {token}"},
           timeout=10.0,
       )


   @mcp.tool()
   def fetch_customer(customer_id: str) -> dict:
       """Return the billing profile for one customer by id."""
       with _client() as client:
           response = client.get(f"/customers/{customer_id}")
           response.raise_for_status()
           return response.json()


   @mcp.tool()
   def list_open_invoices(customer_id: str, limit: int = 20) -> list[dict]:
       """List a customer's open invoices, capped at MAX_ROWS."""
       limit = max(1, min(limit, MAX_ROWS))
       with _client() as client:
           response = client.get(
               "/invoices", params={"customer": customer_id}
           )
           response.raise_for_status()
           rows = response.json().get("items", [])
       return rows[:limit]
   ```

   Done when: the module imports cleanly in a bare interpreter and its
   tool list matches the design exactly.
5. Validate locally. Import the module, read each tool's declared input
   schema, list the tools, and make at least one real call per tool —
   through a local client or the SDK's corresponding dev command — checking
   returned data shapes, not just exit status. Prefer a JSON output mode
   when the client offers one. Done when: every tool has one recorded
   successful call.
6. Serve and re-validate. Expose the server through `zavorth mcp serve`,
   then repeat the list and the same calls from Zavorth against the served
   surface. Done when: the served surface answers the same calls.
7. Package. Re-run the quality bar, package with `zavorth package`, store
   the result in the vault, and document the required environment
   variables alongside it. Done when: the vault copy installs and runs in
   a clean environment.

## Pitfalls

- Wrapping the entire API before the first slice proves its worth.
- Vague names such as `run` or `process` that force callers to guess.
- Hardcoded tokens, or secrets echoed into logs and errors.
- Uncapped responses that flood the caller's context.
- Publishing a tool that never answered a real call.
- Returning raw upstream error dumps instead of a short explanation with a
  next step.
- Adding resources and prompts by reflex; each one must earn its place.
- Skipping the served re-validation because local calls passed.

## Verification

The server is done when the module imports without side effects, the tool
list matches the designed surface exactly, every tool answered one real
call locally and again through `zavorth mcp serve`, credentials stayed in
environment variables, and the packaged artifact in the vault installs and
runs in a clean environment.
