/**
 * Joins class names, dropping anything falsy.
 *
 * The package deliberately carries no class-name dependency: the join is four
 * lines, and a dependency would force every host to agree on a version of it.
 */
export function cx(...values: ReadonlyArray<string | false | null | undefined>): string {
  return values.filter((value): value is string => Boolean(value)).join(' ');
}
