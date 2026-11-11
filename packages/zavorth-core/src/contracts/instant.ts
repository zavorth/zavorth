/**
 * An instant in time, expressed as milliseconds since the Unix epoch.
 *
 * Zavorth keeps instants as plain numbers so that TTL windows and expiry
 * checks stay exact arithmetic instead of date parsing. Hosts that need a
 * human-readable rendering convert the value on their own.
 */
export type InstantMs = number;
