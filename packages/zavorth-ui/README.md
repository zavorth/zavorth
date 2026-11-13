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

Colours live in four tiers, and a component reads the tier that answers its
question:

| Tier | Prefix | Holds |
| --- | --- | --- |
| static | `--zv-static-*` | raw, theme-independent values |
| skin | `--zv-skin-*` | the palette a theme replaces |
| alias | `--zv-alias-*` | roles: surfaces, text, borders, status |
| specific | `--zv-specific-*` | component decisions |

A component never reads a static token. Static values are raw material; the
alias tier is the vocabulary; the skin tier is what a theme fills.

### Themes

A theme has two independent axes:

- the **mode** decides brightness — `light`, `dark`, or `system`, which follows
  the operating system;
- the **skin** decides identity — which colours the product wears. A skin
  paints in both modes.

The host mounts the provider once and says nothing else:

```tsx
import { ThemeProvider } from '@zavorth/ui';

<ThemeProvider>
  <App />
</ThemeProvider>
```

Every surface is then themed by construction: it reads a role, and the role
resolves through the palette that is on screen. A surface built tomorrow needs
no theme wiring at all.

The mode is an explicit scope (`data-zv-mode`), not a `light-dark()` call: a
purple skin needs different neutrals at noon and at midnight, and one static
ramp cannot say that. The skin is named on the same root
(`data-zv-skin`).

The default skin is the stylesheet's own palette, so applying it removes the
override instead of writing one. The choice is persisted in `localStorage` and
synchronised across windows through the `storage` event.

To offer the choice to the operator, render the picker:

```tsx
import { ThemePicker } from '@zavorth/ui';

<ThemePicker />
```

Hovering a skin previews it without committing; clicking commits it. The
inline boot script (`ZAVORTH_THEME_BOOT_SCRIPT`) paints the chosen palette
before the bundle loads, so a new window never opens on the wrong theme.

### Settings

The settings surface lives here because the package is where the tests are.
A host feeds it the facts it alone knows and renders the rest:

```tsx
import { SettingsView } from '@zavorth/ui';

<SettingsView
  host={{
    locale,
    followsSystemLocale: preference === null,
    systemLanguageTag: navigator.language,
    onLocaleChange: async (next) => {
      await setLocale(next);
    },
    systemInfoStatus: 'ready',
    systemInfo: { appVersion: '2.0.0', platform: 'Windows' },
  }}
  activeTab={tab}
  onTabChange={setTab}
  onNavigateBack={closeSurface}
/>
```

The tab registry (`SETTINGS_TABS`) is the single list of what exists. A tab
is added when the product can act on it, and `parseSettingsTab` is what turns
a link's `?tab=` into a tab that exists — an unknown name falls back to the
default instead of rendering nothing.

The host says how far it got, because "the facts are unknown" is four
different facts: `loading`, `ready`, `unavailable` (there is no bridge to
read them) and `error` (the bridge refused, and offers another attempt).
Only a fact the host genuinely does not have is shown as unknown.

`onLocaleChange` rejects when the choice could not be written to disk. The
surface then says that the language is live in this window but will not
survive a restart — the operator is never told a preference was saved when it
was not.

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

English is the source of truth. Every other locale is an override merged onto
English, so a missing translation falls back instead of breaking a screen.
The gap is measured by `npm run zavorth:i18n:coverage` at the repository root.

Every locale the product ships carries every entry of the catalogue: the
suites fail when a locale lacks an entry, drifts a placeholder, loses the
product name or renames a palette. `npm run i18n:fill` at the repository root
closes the gap through the translation engine of the product (or through any
OpenAI-compatible endpoint, when `ZAVORTH_I18N_BASE_URL`,
`ZAVORTH_I18N_API_KEY` and `ZAVORTH_I18N_MODEL` are set), and it refuses the
curated pair, whose text is written by hand.

### Host contract

The package never reaches for the machine. Anything that needs native power —
opening a URL, reading the clipboard, picking a folder — arrives as an
optional capability of the host:

```tsx
import { HostProvider, createHost } from '@zavorth/ui';

const host = createHost(
  { kind: 'desktop', openExternal: (url) => window.zavorthDesktop.openExternal(url) },
  {
    locale: 'en',
    themeMode: 'dark',
    themeSkinId: 'nord',
    setThemeMode: setDesktopThemeMode,
    setThemeSkin: setDesktopThemeSkin,
  },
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
- A new entry is carried to every locale the product ships, in the same change, or the suites fail.
- Comments and identifiers are English-first.
- `npm run typecheck` and `npm test` must be green before a change lands.

## License

MIT.
