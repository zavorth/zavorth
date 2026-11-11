# @zavorth/core

The shared domain vocabulary of Zavorth: the effort ladder, the approval
postures, the agent roster, the marketplace catalogues and the contracts that
tie them together.

## Prerequisites

- Node.js 22 or newer
- Bun 1.3 or newer (the package carries its own `bun.lock`)

## Setup

```sh
bun install
```

The package has no runtime dependencies and no peer dependencies. It ships
TypeScript sources and is consumed through the exports map, either through a
workspace alias or through a path mapping in the host application.

## Usage

```ts
import {
  decideReasoningScale,
  normalizeEffortLevel,
  resolveEffortApproval,
  resolveEffortBudget,
} from '@zavorth/core';

const level = normalizeEffortLevel('ultra_code'); // 'ultra-code'
const budget = resolveEffortBudget(level);
const approval = resolveEffortApproval(level, budget);

approval.reasons; // ['premium synthesis tier', 'large fanout route', 'budget above quiet lane']
```

Every module is also reachable on its own, so a host only pays for what it
imports:

```ts
import { computePendingApprovalExpiry } from '@zavorth/core/domain/approval';
import { selectUsableModel } from '@zavorth/core/domain/agents';
import { rankAgentCatalogue } from '@zavorth/core/domain/marketplace';
import { createGatewayRequest } from '@zavorth/core/infrastructure/gateway';
```

### Effort

Four levels — `low`, `standard`, `high`, `ultra-code` — each with a budget, a
routing table and an approval verdict. The ladder is a Zavorth concept; the
provider reasoning vocabulary is a different scale, and the two only meet
through `mapEffortToProviderReasoning`.

### Approval

Postures, grant scopes and the risk time-to-live tables. A pending request
that passed its window is expired, and an expired request is never an
approval.

### Agents

The roster, the personas, the handoff envelope and the scopes that fence in a
delegated agent. The handoff preview is inert by construction: its receipt
states that no provider was called, no tool ran and nothing durable changed.

### Marketplace

The agent and skill catalogues, their lookup and their ranking. A ranking is
verified first, then rating, then downloads, and the identifier breaks the
remaining ties so the order never moves.

### Contracts and gateway

The contracts layer holds the shapes that more than one domain needs:
instants, actors, results, receipts and pages. The gateway is a port: two
interfaces and the envelopes between them, with no socket and no fetch. A
transport is implemented on the host side and plugged in here.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Type-checks the package under `strict` with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. |
| `npm test` | Runs the Vitest suites. |

## Contributing guidelines

- The domain layer stays framework-free: no React, no Electron, no Solid, no
  browser API and no Node built-in.
- Identifiers, comments and prose are English-first.
- A new vocabulary word belongs to one domain and is exported from that
  domain's barrel; the root barrel re-exports the public surface.
- Every non-trivial exported function carries a JSDoc block with its
  parameters and its return value.
- Behaviour is covered by a test that mirrors the source layout.
- `npm run typecheck` and `npm test` must be green before a change lands.

## License

MIT.
