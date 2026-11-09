import { atom, type WritableAtom } from 'nanostores'

import { readKey, writeKey } from './storage'

// Reactive atoms backed by localStorage: each atom seeds itself through the
// single storage choke point (keeping every access observable) and flushes on
// change, eliminating hand-wired subscribe calls at every consumer.
//
//   export const $darkHud = persistentAtom('zavorth.showcase.dark_hud', false, Codecs.bool)

// Bidirectional shape adapter between the runtime value and its durable string
// form. `decode` is guaranteed to receive an actual stored string (missing keys
// resolve to the caller's default beforehand); when `encode` yields null the
// entry is erased rather than persisted.
export interface Codec<T> {
  decode(raw: string): T
  encode(value: T): null | string
}

export const Codecs = {
  bool: { decode: raw => raw === 'true', encode: (value: boolean) => String(value) } as Codec<boolean>,
  nullableText: { decode: raw => raw, encode: value => value } as Codec<null | string>,
  text: { decode: raw => raw, encode: (value: string) => value } as Codec<string>,
  // Matches the string[] helpers in ./storage: non-string members are dropped
  // and an empty list wipes the entry instead of writing "[]".
  stringArray: {
    decode: raw => {
      const parsed = JSON.parse(raw) as unknown

      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
        : []
    },
    encode: value => (value.length === 0 ? null : JSON.stringify(value))
  } as Codec<string[]>,
  // Matches the record helpers in ./storage: anything that isn't a plain
  // string-valued object decodes to an empty record.
  stringRecord: {
    decode: raw => {
      const parsed = JSON.parse(raw) as unknown

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {}
      }

      return Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      )
    },
    encode: value => JSON.stringify(value)
  } as Codec<Record<string, string>>,
  /** JSON with an optional sanitizer for untrusted persisted shapes. */
  json<T>(sanitize?: (value: unknown) => T): Codec<T> {
    return {
      decode: raw => {
        const parsed = JSON.parse(raw) as unknown

        return sanitize ? sanitize(parsed) : (parsed as T)
      },
      encode: value => JSON.stringify(value)
    }
  }
}

export function persistentAtom<T>(key: string, fallback: T, codec: Codec<T> = Codecs.json<T>()): WritableAtom<T> {
  const raw = readKey(key)
  let initial = fallback

  if (raw !== null) {
    try {
      initial = codec.decode(raw)
    } catch {
      initial = fallback
    }
  }

  const $value = atom<T>(initial)

  // Persist CHANGES only — never the creation-time value. nanostores'
  // subscribe fires immediately, and writing what was just read back is a
  // no-op at best; at worst it is a data-loss clobber: on a cold boot the
  // renderer bundle can run against a storage snapshot that has not caught
  // up yet (an early hidden/boot load of the same bundle sees an empty
  // area), and echoing the fallback back out overwrites the real record
  // other loads are about to read. Observed with the unread-dot records:
  // the early load wrote `{}` over a populated store between the disk read
  // and the main window's module init.
  let creationEmission = true

  $value.subscribe(value => {
    if (creationEmission) {
      creationEmission = false

      return
    }

    writeKey(key, codec.encode(value))
  })

  return $value
}
