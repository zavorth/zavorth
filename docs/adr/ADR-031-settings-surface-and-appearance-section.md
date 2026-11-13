# ADR: A settings surface for the new desktop, with the theme under Appearance

- Status: accepted
- Date: 2026-11-13
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)
- Related: ADR-030 (the skin tier and the two-axis theme model)

## Context

The theme picker was placed in the popover titled **Display Options**, in the
sidebar of the new desktop. That popover configures how the conversations of
the *chosen project* are laid out — group by, sort, auto-pin, archived only,
mark all as read. It is a control over the session list, not a control over
the application.

Putting a theme picker there was wrong on two counts. It told the operator
that the theme is a property of the project, which it is not — the theme is a
property of the window and is shared by every project. And it buried the
product's only identity control in a menu item two levels deep, behind a row
that expands into a side panel.

The legacy desktop solved this the obvious way: it has a **Settings** surface,
with a navigation rail, and **Appearance** is one of its sections. The new
desktop had no Settings at all, so the theme picker went where there was
room. The room was wrong.

## Alternatives considered

1. **Leave the picker in the display-options popover.** Rejected: it keeps the
   theme scoped to a project, which contradicts how the theme is stored
   (`localStorage`, per origin, shared by every window) and how it is painted
   (the document root, shared by every surface).
2. **Put the theme in a "General" tab of a new Settings surface.** Considered
   and rejected: the legacy treats Appearance as its own section, and the
   operator's request was to mirror the legacy's information architecture. A
   theme is twenty-three skins plus a brightness axis — it is a catalogue, not
   a row in a form.
3. **Copy the legacy's Settings pixel for pixel.** Rejected: the legacy is a
   different codebase with a different visual language. The *information
   architecture* is worth mirroring; the pixels are not. The new surface is
   built from the design system.
4. **Announce every legacy section in the new desktop, empty.** Rejected: an
   entry that opens an empty pane is a promise the product cannot keep. A
   section appears when the capability behind it exists.
5. **A settings surface in the design system, fed by the desktop.**
   Chosen.

## Decision

### The surface belongs to the design system

`packages/zavorth-ui/src/features/settings/` owns the surface: the rail, the
panels, the tab registry, the stylesheet, and the copy. The desktop owns only
what the design system cannot know — the language the operator picked and the
facts about the machine — and injects them through a `SettingsHost` contract.

The reason is testability. The new desktop carries no test suite; the design
system carries one. A surface that lives in the desktop is a surface nobody
can prove, and the rules that make settings good (the rail names what exists,
a choice reaches the host, a link names a tab that exists) are exactly the
rules that need proving.

### Appearance is a section of its own

The navigation is the legacy's, cut down to what the new desktop can honestly
offer:

| Tab          | What it holds                                        | Capability it needs |
| ------------ | ---------------------------------------------------- | ------------------- |
| `general`    | Language: the locale, or "follow the system"          | `LocaleBus` — exists |
| `appearance` | Theme: the brightness mode and the twenty-three skins  | ADR-030 — exists |
| `about`      | Version, platform, architecture, Electron, workspace   | `SystemBridge` — exists |

`about` is separated from the two above it by a rule, because it is not a
preference: it is a statement of fact.

### The parity map with the legacy

The legacy's rail, in order, and what each entry needs before it can ship in
the new desktop:

| Legacy entry                                  | Needs |
| --------------------------------------------- | ----- |
| `config:model`                                | a model configuration service (`model_context_length`, `fallback_providers`) |
| `config:chat`                                 | a configuration service (`display.personality`, `timezone`, `display.show_reasoning`, `agent.image_input_mode`) |
| `config:appearance`                           | **shipped** — the theme |
| `config:workspace`                            | a configuration service (`terminal.cwd`, repository scanning, code execution mode) |
| `config:safety`                               | a configuration service (permission and approval defaults) |
| `config:browser`                              | a browser profile and a model-blind vault fill |
| `vault`                                       | a credential store (the legacy puts it beside the browser because it feeds it) |
| `config:memory`                               | a memory service and a context budget |
| `config:voice`                                | a voice pipeline (stt and tts) |
| `config:advanced`                             | a configuration service (network, updates, non-interactive updates) |
| `notifications`                               | a notification policy and a delivery channel |
| `billing`                                     | a usage and plan service |
| `providers` (`accounts`, `keys`, `custom-endpoints`, `local`) | a provider registry, a key store, an endpoint registry, a local model runner |
| `gateway`                                     | a gateway connection profile |
| `keybinds`                                    | a keybinding registry |
| `keys` (`tools`, `settings`)                  | a tool permission and credential registry |
| `sessions` (archived chats)                   | a session archive |
| `about`                                       | **shipped** — the version and the machine |

The legacy also had a search pill that opened a settings-scoped command
palette, and a footer that exported, imported and reset the configuration.
Both wait for a configuration service: there is nothing to search across yet,
and nothing to export.

Nothing above is blocked by this ADR. It is a map of what the new desktop
still owes the legacy, written down so that the next section is added in the
order the product needs it rather than in the order the legacy listed it.

### The display options popover loses the theme

The popover keeps what it was always for — how the conversation list is laid
out — and the theme row and its side panel are gone. The popover gains its own
trigger in the sidebar, next to the gear: the gear opens Settings, the list
button opens the display options. One door per meaning.

The popover is also renamed, to **Conversation list options**: next to
*Settings → Appearance → Theme*, a menu called *Display Options* sounded like
the global appearance of the application. A control is named after the scope
it governs, not after the screen it happens to sit on.

The menu opens next to the button that opened it. A menu that appears at a
fixed distance from its trigger breaks the relation between the click and the
result, which is the only thing that tells the operator what the menu belongs
to.

### The surface says what it knows, and what it does not

The About tab answers with one of four states — reading, ready, unavailable,
failed — because `null` means four different things and collapsing them hides
a failure behind the word *unknown*. *Unknown* is reserved for a fact the host
genuinely does not have. A failed read offers another attempt.

The same rule governs the language. A choice that cannot be written to disk
is applied to the window and reported as such: the operator is told that the
language is live now and will be lost when the application closes. A screen
that says *saved* when nothing was saved is worse than a screen that says
nothing.

The language the operating system asks for is stated in the language the
operator is reading, and a system language the product does not carry is
named as a fallback rather than quietly replaced by the default. The search
field matches the name of a language in the operator's own language, because
that is the name they type.

Runtime translations are stored per locale and requested again after every
switch. A single flat map lets the answer for one language sit on screen
after the operator has chosen another.

### The surface registry moves out of the marketplace

`activeSurfaceStore` was living in `core/marketplace/MarketplaceBus.ts`, which
made the marketplace the owner of the shell's navigation. It now lives in
`core/shell/SurfaceBus.ts`, next to the shell that renders it, and the surface
list is `workspace | marketplace | bots | settings`. The feature buses keep
their own business; the shell keeps the navigation.

### The tab travels in the address bar

`?tab=appearance` opens the settings on the appearance tab, exactly as the
legacy's `?tab=` and `?pview=` did. The history entry is replaced rather than
pushed: the tab is part of where the operator is, not a step they can walk
back through. An unknown tab falls back to the default instead of rendering
nothing — and the surface says that the section asked for does not exist. The
broken link is left in the address bar: rewriting it would erase the very
fact the notice is about.

### The platform is named for the operator

`process.platform` and `process.arch` are identifiers for the program, not
for the person: `win32` and `x64` are not what anybody calls their computer.
The bridge translates them once, at the boundary, and the surface shows
*Windows*, *macOS*, *Linux* and *64-bit*.

The folder the About tab names is the workspace the operator has chosen, not
the directory the process happens to start in.

### A failure that is swallowed is a failure that is lied about

The bridge that writes the language preference used to log the failure and
carry on. The renderer never heard about it, so the surface never showed the
warning it had been built to show: the operator chose a language, the window
spoke it, and the choice was gone on the next launch, with nothing said.

The write now raises. The renderer turns a rejected write into the warning,
and the warning keeps its place next to the language list, with another
attempt.

### The name of a language keeps its script

`Intl.DisplayNames` was asked about the language subtag alone, so *zh-Hant* and
*zh* were both called *Chinese*. An operator looking for traditional Chinese
found nothing, and the sentence that names the system language said *Chinese*
while the product spoke traditional Chinese.

The whole tag is named now. The search finds *Traditional Chinese*, and the
sentence that names the system language names the script the product will
actually speak.

### The groups are the controls the browser owns

Both the language list and the brightness group are native radio groups. The
browser then owns the keyboard contract of a radio group — arrows move and
choose, and the tab order stops at the group — instead of the product
announcing a contract it does not implement.

The language list is not disabled while a choice is being saved: a control that
is disabled under the operator's finger loses the focus, and the keyboard walk
through the list ends there. The list says *Saving…* while the answer is on
its way.

### The popover is a group of buttons, and it behaves like one

The display-options popover announced itself as a menu and kept none of the
menu's contract: no arrow keys, no Escape, no focus inside, and a click on
its own button closed it and reopened it.

It is a labelled group of buttons now. The buttons that are on or off say so
with `aria-pressed`, the values that change are announced, Escape closes it,
the focus goes into it when it opens and comes back to the button when it
closes with the keyboard, and pressing the button again closes it.

The menu is aligned to the left edge of its button and sits eight pixels
above it. The alignment is deliberate: the menu reads as attached to the
button that opened it, and the distance between them is the same in both
directions.

### The product does not invent an operator

The sidebar greeted every operator with a name and a role that were written
into the code. There is no account service in the new desktop yet, so the row
is left out instead of showing a name that is not the operator's. The design
system still takes the identity as a prop, so the row comes back the day
there is an account to read it from.

The native folder picker takes its title from the renderer, in the language
the operator reads. A native dialog that says something else is a dialog the
operator has to translate in their head.

### A blank tab parameter names no tab

`?tab=` names no section, so it is not a request for one: the operator stays
where they were, and no alarm appears about a section that was never asked
for. Only a parameter that names a section the product does not have produces
the notice — and that one does open the settings, on the default tab.

### The last choice is the one that owns the screen

Two language changes can be on their way at the same time: the operator
picks one, the host is still answering, and the operator picks another. The
newer choice owns the screen. An older answer that arrives late must not
clear the state of the choice the operator is waiting for, must not put its
language back on screen, and must not report a failure about a language the
operator has already replaced.

The rule lives in two places on purpose: the panel decides which request owns
its state, and the locale bus decides which request owns the window.

### The popover follows the window

The menu is placed next to the button that opened it, and it is placed again
when the window changes shape. A menu that stays where it was while the
window moves is no longer next to the button that opened it, and the relation
between the click and the result is the only thing that tells the operator
what the menu belongs to.

## Consequences

- The theme is where the operator expects it: one click on the gear, one tab
  further. It is no longer reachable only through a project-scoped menu.
- The settings surface is testable, because it lives where the tests live.
- The new desktop has a visible, finite list of preferences, and every entry
  in it does something. The list grows one capability at a time.
- The sidebar gains a button. The gear and the list button are different
  meanings, and a control that means two things is a control nobody can find.
- The shell's navigation has a home of its own, and the marketplace no longer
  owns the question of which surface is on screen.
- The legacy's `Display Options` popover is no longer the place where the
  product's identity is chosen, which is where it never belonged.
