export function percentile(series, ratio) {
  if (!series.length) {
    return 0
  }

  const sorted = [...series].sort((a, b) => a - b)
  const targetIndex = Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))

  return sorted[targetIndex]
}

export function summarize(series) {
  const round2 = val => Math.round(val * 100) / 100

  if (!series.length) {
    return { max: 0, mean: 0, min: 0, n: 0, p50: 0, p90: 0, p95: 0, p99: 0 }
  }

  const ordered = [...series].sort((a, b) => a - b)
  const average = series.reduce((sum, current) => sum + current, 0) / series.length

  return {
    max: round2(ordered[ordered.length - 1]),
    mean: round2(average),
    min: round2(ordered[0]),
    n: series.length,
    p50: round2(percentile(ordered, 0.5)),
    p90: round2(percentile(ordered, 0.9)),
    p95: round2(percentile(ordered, 0.95)),
    p99: round2(percentile(ordered, 0.99))
  }
}

export function median(series) {
  return percentile(series, 0.5)
}

export function frameHistogram(frameIntervals) {
  const distribution = {
    '100-200': 0,
    '16.7-33': 0,
    '33-50': 0,
    '50-100': 0,
    '<=16.7': 0,
    '>200': 0
  }

  for (const interval of frameIntervals) {
    if (interval <= 16.7) distribution['<=16.7']++
    else if (interval <= 33) distribution['16.7-33']++
    else if (interval <= 50) distribution['33-50']++
    else if (interval <= 100) distribution['50-100']++
    else if (interval <= 200) distribution['100-200']++
    else distribution['>200']++
  }

  return distribution
}
