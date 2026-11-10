# @zavorth/ui

The shared design system of Zavorth. One set of tokens, one icon registry, one
localization mechanism, one set of primitives, consumed by every host surface.

The desktop and the dashboard do not merely look alike: they render the same
components, so a change to the system lands in both at once.

## Prerequisites

- Node.js 22 or newer
- npm 11 or newer (the package carries its own `package-lock.json`)

## Setup

```sh
npm install
```

The package is consumed through a Vite alias and a TypeScript path mapping —
the repository is not an npm workspace, so no workspace protocol is used.

## Usage

Import the stylesheet once, at the root of the host application:

```ts
import '@zavorth/ui/styles.css';
```

Then read the package through its public entry point:

```tsx
import { Button, Card, CardBody, CardTitle, Icon, I18nProvider } from '@zavorth/ui';

export function Example(): React.JSX.Element {
  return (
    <I18nProvider locale="pt">
      <Card>
        <CardTitle>Effort</CardTitle>
        <CardBody>
          <Button variant="primary" iconStart="chrome.bolt">
            Apply
          </Button>
        </CardBody>
      </Card>
    </I18nProvider>
  );
}
```

### Tokens

Colours live in three tiers, and a component reads the tier that answers its
question:

| Tier | Prefix | Holds |
| --- | --- | --- |
| static | `--zv-static-*` | raw, theme-independent values |
| alias | `--zv-alias-*` | roles: surfaces, text, borders, status |
| specific | `--zv-specific-*` | component decisions |

A component never reads a static token. Static values are raw material; the
alias tier is the vocabulary.

Both themes live in one place: the alias tier resolves through `light-dark()`,
and the host pins a theme with `data-zv-theme` on the document root.

### Icons

Icon names carry their family, so a component cannot use an editor glyph in
the chrome:

- `chrome.*` — Tabler. Navigation, actions, state.
- `editor.*` — Codicon. Files, branches, terminals, symbols, status.

The registry is closed. An icon that is not declared does not exist.

### Motion

A surface is in exactly one motion state, published as `data-zv-motion`:
`animating`, `dragging` or `steady`. The steady state is expressed by the
absence of the attribute, so "no animation" is the default.

### Localization

English is the source of truth. Every other locale is a partial override
merged onto English, so a missing translation falls back instead of breaking a
screen. The gap is measured by `npm run zavorth:i18n:coverage` at the
repository root.

### Host contract

The package never reaches for the machine. Anything that needs native power —
opening a URL, reading the clipboard, picking a folder — arrives as an
optional capability of the host:

```tsx
import { HostProvider, createHost } from '@zavorth/ui';

const host = createHost(
  { kind: 'desktop', openExternal: (url) => window.zavorthDesktop.openExternal(url) },
  { locale: 'en', theme: 'dark', setTheme: setDesktopTheme },
);
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Type-checks the package under `strict` with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. |
| `npm test` | Runs the Vitest suites. |

## Contributing guidelines

- Tokens are added to the tier that owns the decision, never as a one-off value inside a component.
- A primitive is added when at least two surfaces need it, and it owns its behaviour rather than its markup.
- Every user-facing string enters the English catalogue first; a new locale key is a breaking change for the catalogue type.
- Comments and identifiers are English-first.
- `npm run typecheck` and `npm test` must be green before a change lands.

## License

MIT.
