import { readFileSync, writeFileSync } from 'node:fs'

const STANDARD_TOLERANCE = { tolAbs: 1, tolFrac: 0.25 }

export function loadBaseline(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return { _meta: {}, scenarios: {} }
  }
}

export function compareScenario(scenarioName, measuredMetrics, baselineCatalog) {
  const referenceScenario = baselineCatalog.scenarios?.[scenarioName]
  const effectiveTolerance = { ...STANDARD_TOLERANCE, ...(referenceScenario?.tolerance ?? {}) }
  const comparisonRows = []
  let hasRegressed = false

  for (const [metricName, measuredValue] of Object.entries(measuredMetrics)) {
    if (typeof measuredValue !== 'number') {
      continue
    }

    const baselineValue = referenceScenario?.metrics?.[metricName]

    if (typeof baselineValue !== 'number') {
      comparisonRows.push({
        baseline: null,
        limit: null,
        measured: measuredValue,
        metric: metricName,
        status: 'new'
      })
      continue
    }

    const maxAllowedLimit = baselineValue * (1 + effectiveTolerance.tolFrac) + effectiveTolerance.tolAbs
    const exceedsLimit = measuredValue > maxAllowedLimit
    hasRegressed = hasRegressed || exceedsLimit

    comparisonRows.push({
      baseline: baselineValue,
      diff: measuredValue - baselineValue,
      limit: Math.round(maxAllowedLimit * 10) / 10,
      measured: measuredValue,
      metric: metricName,
      status: exceedsLimit ? 'regressed' : 'ok'
    })
  }

  return { regressed: hasRegressed, rows: comparisonRows }
}

export function updateBaselineMetrics(filePath, updatedScenarioMetrics) {
  const currentBaseline = loadBaseline(filePath)
  currentBaseline._meta = {
    ...currentBaseline._meta,
    updated: new Date().toISOString()
  }

  currentBaseline.scenarios = {
    ...currentBaseline.scenarios,
    ...updatedScenarioMetrics
  }

  writeFileSync(filePath, JSON.stringify(currentBaseline, null, 2) + '\n', 'utf8')
}
