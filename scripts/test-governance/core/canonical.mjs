import { createHash } from 'node:crypto';

export function canonicalize(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Cannot canonicalize a non-finite number.');
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  if (typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
      throw new Error('Only plain JSON values can be canonicalized.');
    }
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  throw new Error('Only plain JSON values can be canonicalized.');
}

export function sha256(value) {
  return createHash('sha256').update(canonicalize(value), 'utf8').digest('hex');
}

export function parseShard(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const match = /^(\d+)\/(\d+)$/.exec(String(value));
  if (!match) {
    throw new Error(`Invalid shard value: ${String(value)}.`);
  }
  const shard = { index: Number(match[1]), count: Number(match[2]) };
  if (shard.index < 1 || shard.count < 1 || shard.index > shard.count) {
    throw new Error(`Shard index must be between 1 and the shard count: ${String(value)}.`);
  }
  return shard;
}

export function median(values) {
  if (values.length === 0) {
    return null;
  }
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 1
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
}
