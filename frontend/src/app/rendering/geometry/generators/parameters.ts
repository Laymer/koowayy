export type Parameters = Readonly<Record<string, unknown>>;

/**
 * Checks that exactly the named parameters are present and that each is a positive number.
 * Names ending in `Count` must be whole numbers.
 */
export function readParameters<const Names extends readonly string[]>(
  parameters: Parameters,
  names: Names,
): Record<Names[number], number> {
  const unknown = Object.keys(parameters).filter((name) => !names.includes(name));
  if (unknown.length > 0) throw new Error(`Unknown geometry parameters: ${unknown.join(', ')}`);

  return Object.fromEntries(
    names.map((name) => {
      const value = parameters[name];
      const valid =
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value > 0 &&
        (!name.endsWith('Count') || Number.isInteger(value));
      if (!valid) throw new Error(`Invalid geometry parameter ${name}: ${String(value)}`);
      return [name, value];
    }),
  ) as Record<Names[number], number>;
}

/** Rejects dimensions that contradict each other, such as a hole larger than its part. */
export function requireThat(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid geometry: ${message}`);
}
