export function boundedText(value, maximum) {
  return [...String(value)].map((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127 ? ' ' : character;
  }).join('').slice(0, maximum);
}

export function boundedDiscards(entries, maximumReasons) {
  const counts = new Map();
  for (const entry of entries) {
    counts.set(entry.reason, (counts.get(entry.reason) || 0) + entry.count);
  }
  const ordered = [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => left.reason.localeCompare(right.reason));
  if (ordered.length <= maximumReasons) {
    return ordered;
  }
  const retained = ordered.slice(0, maximumReasons - 1);
  const omittedReasons = ordered.length - retained.length;
  const existingLimit = retained.find((entry) => entry.reason === 'discard-reason-limit');
  if (existingLimit) {
    existingLimit.count += omittedReasons;
  } else {
    retained.push({ reason: 'discard-reason-limit', count: omittedReasons });
  }
  return retained.sort((left, right) => left.reason.localeCompare(right.reason));
}
