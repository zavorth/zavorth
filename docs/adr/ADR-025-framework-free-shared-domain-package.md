# ADR: The shared domain package is framework-free and host-free

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The surfaces of Zavorth disagreed about vocabulary. The desktop called an
effort level `ultra-code`; the dashboard called the same thing `max`; the
backend had a third spelling. Each surface had its own approval rules, its
own notion of a marketplace entry and its own shape for a result.

The vocabulary has to live somewhere, and that somewhere must not belong to a
surface. If the vocabulary lives in the desktop, the dashboard cannot speak it
without depending on a desktop. If it lives in the backend, every host has to
call the backend to know what a word means.

## Alternatives considered

1. **Keep the vocabulary in the backend and let the hosts call it.** Rejected:
  a host would need a round trip to learn what a level is, and the host could
  not render a level it had not fetched.
2. **Put the vocabulary in the shared UI package.** Rejected: the UI package
  is React. A domain rule that needs React is a domain rule that cannot be
  tested without a DOM and cannot be used by a non-React host.
3. **A framework-free domain package, consumed by every host.** Chosen.

## Decision

`packages/zavorth-core` holds the vocabulary: the effort ladder, the approval
postures, the agent roster, the marketplace catalogues, the gateway port and
the shared contracts.

The package has no runtime dependency and no peer dependency. Its rule is
absolute: every import in the package is relative. That single rule forbids
a UI framework, Electron, Solid, a browser global, a Node built-in in the
domain, and a dependency on another Zavorth package.

The domain speaks in types and pure functions. A gateway is a port with two
interfaces and the envelopes between them; a transport is implemented on the
host side and plugged in.

The boundary gate reads the syntax tree rather than the text, so a banned
word in a comment never trips it, and it names every violation it finds.

## Consequences

- Every host speaks the same words, and the words are testable without a
  renderer, a socket or a clock.
- The domain cannot drift with a host, because it cannot import one.
- A host that needs a new domain rule adds it here and the rule reaches every
  host at once.
- Two scales that look alike stay apart: the Zavorth effort ladder and the
  provider reasoning scale are separate vocabularies, and merging them would
  collapse three different questions into one enum.
- The package cannot depend on anything, which is a constraint at the moment
  a rule would like a library. The answer is to write the small piece, in
  the package, with a test.
- Adding a vocabulary word to a domain barrel is a public-surface change, and
  the public-surface ratchet notices when a symbol disappears.
