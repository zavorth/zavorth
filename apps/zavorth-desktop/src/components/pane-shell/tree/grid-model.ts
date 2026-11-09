export const MULTIPLIER = 10000
export const MIN_ZONE_SIZE = 500

export interface GridLayout {
  rows: number
  columns: number
  rowPercents: number[]
  columnPercents: number[]
  cellChildMap: number[][]
}

export interface GridZone {
  index: number
  left: number
  top: number
  right: number
  bottom: number
}

export interface GridResizer {
  orientation: 'horizontal' | 'vertical'
  negativeSideIndices: number[]
  positiveSideIndices: number[]
}

export function prefixSum(list: number[]): number[] {
  const result: number[] = [0]
  let currentAccumulator = 0

  for (const element of list) {
    currentAccumulator += element
    result.push(currentAccumulator)
  }

  return result
}

function calculateAdjacentDeltas(list: number[]): number[] {
  if (list.length <= 1) {
    return []
  }

  const deltas: number[] = []
  for (let idx = 0; idx < list.length - 1; idx++) {
    deltas.push(list[idx + 1] - list[idx])
  }

  return deltas
}

function deduplicateAdjacent(sequence: number[]): number[] {
  if (sequence.length === 0) {
    return []
  }

  const result: number[] = [sequence[0]]
  let lastObserved = sequence[0]

  for (let idx = 1; idx < sequence.length; idx++) {
    const item = sequence[idx]
    if (item !== lastObserved) {
      lastObserved = item
      result.push(item)
    }
  }

  return result
}

export function modelToZones(model: GridLayout): GridZone[] | null {
  const { rows, columns: cols, cellChildMap } = model

  let highestZoneIndex = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      highestZoneIndex = Math.max(highestZoneIndex, cellChildMap[r][c])
    }
  }

  const totalZones = highestZoneIndex + 1
  if (totalZones > rows * cols) {
    return null
  }

  const occurrenceCounts = new Array<number>(totalZones).fill(0)
  const minRows = new Array<number>(totalZones).fill(Number.MAX_SAFE_INTEGER)
  const maxRows = new Array<number>(totalZones).fill(0)
  const minCols = new Array<number>(totalZones).fill(Number.MAX_SAFE_INTEGER)
  const maxCols = new Array<number>(totalZones).fill(0)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const zoneIdx = cellChildMap[r][c]
      occurrenceCounts[zoneIdx]++
      minRows[zoneIdx] = Math.min(minRows[zoneIdx], r)
      minCols[zoneIdx] = Math.min(minCols[zoneIdx], c)
      maxRows[zoneIdx] = Math.max(maxRows[zoneIdx], r)
      maxCols[zoneIdx] = Math.max(maxCols[zoneIdx], c)
    }
  }

  for (let idx = 0; idx < totalZones; idx++) {
    if (occurrenceCounts[idx] === 0) {
      return null
    }

    const expectedArea =
      (maxRows[idx] - minRows[idx] + 1) * (maxCols[idx] - minCols[idx] + 1)
    if (occurrenceCounts[idx] !== expectedArea) {
      return null
    }
  }

  if (
    model.rowPercents.length !== rows ||
    model.columnPercents.length !== cols ||
    model.rowPercents.some(val => val < 1) ||
    model.columnPercents.some(val => val < 1)
  ) {
    return null
  }

  const rowAccumulations = prefixSum(model.rowPercents)
  const colAccumulations = prefixSum(model.columnPercents)

  if (
    rowAccumulations[rows] !== MULTIPLIER ||
    colAccumulations[cols] !== MULTIPLIER
  ) {
    return null
  }

  const zones: GridZone[] = []
  for (let idx = 0; idx < totalZones; idx++) {
    zones.push({
      index: idx,
      left: colAccumulations[minCols[idx]],
      right: colAccumulations[maxCols[idx] + 1],
      top: rowAccumulations[minRows[idx]],
      bottom: rowAccumulations[maxRows[idx] + 1]
    })
  }

  return zones
}

export function modelToResizers(model: GridLayout): GridResizer[] {
  const matrix = model.cellChildMap
  const { rows, columns: cols } = model
  const resizers: GridResizer[] = []

  for (let r = 1; r < rows; r++) {
    for (let startCol = 0; startCol < cols; ) {
      if (matrix[r - 1][startCol] !== matrix[r][startCol]) {
        let endCol = startCol
        while (
          endCol + 1 < cols &&
          matrix[r - 1][endCol + 1] !== matrix[r][endCol + 1]
        ) {
          endCol++
        }

        const positiveIndices: number[] = []
        const negativeIndices: number[] = []

        for (let c = startCol; c <= endCol; c++) {
          negativeIndices.push(matrix[r - 1][c])
          positiveIndices.push(matrix[r][c])
        }

        resizers.push({
          orientation: 'horizontal',
          positiveSideIndices: deduplicateAdjacent(positiveIndices),
          negativeSideIndices: deduplicateAdjacent(negativeIndices)
        })

        startCol = endCol + 1
      } else {
        startCol++
      }
    }
  }

  for (let c = 1; c < cols; c++) {
    for (let startRow = 0; startRow < rows; ) {
      if (matrix[startRow][c - 1] !== matrix[startRow][c]) {
        let endRow = startRow
        while (
          endRow + 1 < rows &&
          matrix[endRow + 1][c - 1] !== matrix[endRow + 1][c]
        ) {
          endRow++
        }

        const positiveIndices: number[] = []
        const negativeIndices: number[] = []

        for (let r = startRow; r <= endRow; r++) {
          negativeIndices.push(matrix[r][c - 1])
          positiveIndices.push(matrix[r][c])
        }

        resizers.push({
          orientation: 'vertical',
          positiveSideIndices: deduplicateAdjacent(positiveIndices),
          negativeSideIndices: deduplicateAdjacent(negativeIndices)
        })

        startRow = endRow + 1
      } else {
        startRow++
      }
    }
  }

  return resizers
}

export function zonesToModel(zones: GridZone[]): GridLayout {
  const xBoundaries = Array.from(
    new Set(zones.flatMap(z => [z.left, z.right]))
  ).sort((a, b) => a - b)
  const yBoundaries = Array.from(
    new Set(zones.flatMap(z => [z.top, z.bottom]))
  ).sort((a, b) => a - b)

  const rowCount = yBoundaries.length - 1
  const colCount = xBoundaries.length - 1

  const model: GridLayout = {
    rows: rowCount,
    columns: colCount,
    rowPercents: calculateAdjacentDeltas(yBoundaries),
    columnPercents: calculateAdjacentDeltas(xBoundaries),
    cellChildMap: Array.from({ length: rowCount }, () =>
      new Array<number>(colCount).fill(0)
    )
  }

  for (let idx = 0; idx < zones.length; idx++) {
    const zone = zones[idx]
    const rowStart = yBoundaries.indexOf(zone.top)
    const rowEnd = yBoundaries.indexOf(zone.bottom)
    const colStart = xBoundaries.indexOf(zone.left)
    const colEnd = xBoundaries.indexOf(zone.right)

    for (let r = rowStart; r < rowEnd; r++) {
      for (let c = colStart; c < colEnd; c++) {
        model.cellChildMap[r][c] = idx
      }
    }
  }

  return model
}

function calculateConvexClosure(
  zones: GridZone[],
  indices: number[]
): { indices: number[]; zone: GridZone } {
  let minLeft = Number.MAX_SAFE_INTEGER
  let maxRight = Number.MIN_SAFE_INTEGER
  let minTop = Number.MAX_SAFE_INTEGER
  let maxBottom = Number.MIN_SAFE_INTEGER

  if (indices.length === 0) {
    return {
      indices: [],
      zone: { index: -1, left: minLeft, right: maxRight, top: minTop, bottom: maxBottom }
    }
  }

  const expandBoundingBox = (z: GridZone) => {
    minLeft = Math.min(minLeft, z.left)
    maxRight = Math.max(maxRight, z.right)
    minTop = Math.min(minTop, z.top)
    maxBottom = Math.max(maxBottom, z.bottom)
  }

  for (const idx of indices) {
    expandBoundingBox(zones[idx])
  }

  let requiresExpansion = true
  while (requiresExpansion) {
    requiresExpansion = false

    for (const z of zones) {
      const zoneArea = (z.bottom - z.top) * (z.right - z.left)
      const overlapLeft = Math.max(minLeft, z.left)
      const overlapRight = Math.min(maxRight, z.right)
      const overlapTop = Math.max(minTop, z.top)
      const overlapBottom = Math.min(maxBottom, z.bottom)

      const intersectedArea =
        Math.max(0, overlapBottom - overlapTop) * Math.max(0, overlapRight - overlapLeft)

      if (intersectedArea !== 0 && intersectedArea !== zoneArea) {
        expandBoundingBox(z)
        requiresExpansion = true
      }
    }
  }

  const enclosedZoneIndices = zones
    .filter(
      z =>
        minLeft <= z.left &&
        z.right <= maxRight &&
        minTop <= z.top &&
        z.bottom <= maxBottom
    )
    .map(z => z.index)

  return {
    indices: enclosedZoneIndices,
    zone: { index: -1, left: minLeft, right: maxRight, top: minTop, bottom: maxBottom }
  }
}

export function mergeClosureIndices(model: GridLayout, indices: number[]): number[] {
  const zones = modelToZones(model)
  return zones ? calculateConvexClosure(zones, indices).indices : []
}

export function doMerge(model: GridLayout, indices: number[]): GridLayout {
  if (indices.length === 0) {
    return model
  }

  const zones = modelToZones(model)
  if (!zones) {
    return model
  }

  const lowestTargetIndex = Math.min(...indices)
  const closure = calculateConvexClosure(zones, indices)
  const closureSet = new Set(closure.indices)

  const unmergedZones = zones.filter(z => !closureSet.has(z.index))
  unmergedZones.splice(lowestTargetIndex, 0, closure.zone)

  return zonesToModel(unmergedZones)
}

export function canSplit(
  model: GridLayout,
  zoneIndex: number,
  position: number,
  orientation: 'horizontal' | 'vertical'
): boolean {
  const zones = modelToZones(model)
  if (!zones || !zones[zoneIndex]) {
    return false
  }

  const target = zones[zoneIndex]
  if (orientation === 'horizontal') {
    return (
      target.top + MIN_ZONE_SIZE <= position &&
      position <= target.bottom - MIN_ZONE_SIZE
    )
  }

  return (
    target.left + MIN_ZONE_SIZE <= position &&
    position <= target.right - MIN_ZONE_SIZE
  )
}

export function splitZone(
  model: GridLayout,
  zoneIndex: number,
  position: number,
  orientation: 'horizontal' | 'vertical'
): GridLayout {
  if (!canSplit(model, zoneIndex, position, orientation)) {
    return model
  }

  const currentZones = modelToZones(model)!
  const candidate = currentZones[zoneIndex]
  const firstHalf = { ...candidate }
  const secondHalf = { ...candidate }

  currentZones.splice(zoneIndex, 1)

  if (orientation === 'horizontal') {
    firstHalf.bottom = position
    secondHalf.top = position
  } else {
    firstHalf.right = position
    secondHalf.left = position
  }

  currentZones.splice(zoneIndex, 0, firstHalf)
  currentZones.splice(zoneIndex + 1, 0, secondHalf)

  return zonesToModel(currentZones)
}

export function canDrag(
  model: GridLayout,
  resizerIndex: number,
  delta: number
): boolean {
  const zones = modelToZones(model)
  const resizers = modelToResizers(model)
  const targetResizer = resizers[resizerIndex]

  if (!zones || !targetResizer) {
    return false
  }

  const extractZoneDimension = (idx: number) => {
    const z = zones[idx]
    return targetResizer.orientation === 'vertical'
      ? z.right - z.left
      : z.bottom - z.top
  }

  for (const idx of targetResizer.positiveSideIndices) {
    if (extractZoneDimension(idx) - delta < MIN_ZONE_SIZE) {
      return false
    }
  }

  for (const idx of targetResizer.negativeSideIndices) {
    if (extractZoneDimension(idx) + delta < MIN_ZONE_SIZE) {
      return false
    }
  }

  return true
}

export function dragResizer(
  model: GridLayout,
  resizerIndex: number,
  delta: number
): GridLayout {
  if (!canDrag(model, resizerIndex, delta)) {
    return model
  }

  const zones = modelToZones(model)!
  const resizer = modelToResizers(model)[resizerIndex]

  for (const idx of resizer.positiveSideIndices) {
    const target = zones[idx]
    if (resizer.orientation === 'horizontal') {
      target.top += delta
    } else {
      target.left += delta
    }
  }

  for (const idx of resizer.negativeSideIndices) {
    const target = zones[idx]
    if (resizer.orientation === 'horizontal') {
      target.bottom += delta
    } else {
      target.right += delta
    }
  }

  return zonesToModel(zones)
}

function distributeEqually(count: number): number[] {
  const distribution: number[] = []
  for (let idx = 0; idx < count; idx++) {
    const nextLimit = Math.floor((MULTIPLIER * (idx + 1)) / count)
    const prevLimit = Math.floor((MULTIPLIER * idx) / count)
    distribution.push(nextLimit - prevLimit)
  }
  return distribution
}

export function initColumns(count: number): GridLayout {
  return {
    rows: 1,
    columns: count,
    rowPercents: [MULTIPLIER],
    columnPercents: distributeEqually(count),
    cellChildMap: [Array.from({ length: count }, (_, i) => i)]
  }
}

export function initRows(count: number): GridLayout {
  return {
    rows: count,
    columns: 1,
    rowPercents: distributeEqually(count),
    columnPercents: [MULTIPLIER],
    cellChildMap: Array.from({ length: count }, (_, i) => [i])
  }
}

export function initGrid(zoneCount: number): GridLayout {
  let optimalRows = 1
  while (Math.floor(zoneCount / optimalRows) >= optimalRows) {
    optimalRows++
  }
  optimalRows--

  let optimalCols = Math.floor(zoneCount / optimalRows)
  if (zoneCount % optimalRows !== 0) {
    optimalCols++
  }

  const model: GridLayout = {
    rows: optimalRows,
    columns: optimalCols,
    rowPercents: distributeEqually(optimalRows),
    columnPercents: distributeEqually(optimalCols),
    cellChildMap: Array.from({ length: optimalRows }, () =>
      new Array<number>(optimalCols).fill(0)
    )
  }

  let currentZoneId = 0
  for (let r = 0; r < optimalRows; r++) {
    for (let c = 0; c < optimalCols; c++) {
      model.cellChildMap[r][c] = currentZoneId++
      if (currentZoneId === zoneCount) {
        currentZoneId--
      }
    }
  }

  return model
}

export function initPriorityGrid(zoneCount: number): GridLayout {
  if (zoneCount === 2) {
    return {
      rows: 1,
      columns: 2,
      rowPercents: [MULTIPLIER],
      columnPercents: [6667, 3333],
      cellChildMap: [[0, 1]]
    }
  }

  if (zoneCount === 3) {
    return {
      rows: 1,
      columns: 3,
      rowPercents: [MULTIPLIER],
      columnPercents: [2500, 5000, 2500],
      cellChildMap: [[0, 1, 2]]
    }
  }

  return initGrid(zoneCount)
}

export function isGridValid(candidate: unknown): candidate is GridLayout {
  if (!candidate || typeof candidate !== 'object') {
    return false
  }

  const grid = candidate as GridLayout
  if (
    typeof grid.rows !== 'number' ||
    typeof grid.columns !== 'number' ||
    grid.rows <= 0 ||
    grid.columns <= 0
  ) {
    return false
  }

  if (
    !Array.isArray(grid.rowPercents) ||
    !Array.isArray(grid.columnPercents) ||
    grid.rowPercents.length !== grid.rows ||
    grid.columnPercents.length !== grid.columns ||
    grid.rowPercents.some(val => typeof val !== 'number' || val < 1) ||
    grid.columnPercents.some(val => typeof val !== 'number' || val < 1)
  ) {
    return false
  }

  if (
    !Array.isArray(grid.cellChildMap) ||
    grid.cellChildMap.length !== grid.rows ||
    grid.cellChildMap.some(
      row =>
        !Array.isArray(row) ||
        row.length !== grid.columns ||
        row.some(val => typeof val !== 'number')
    )
  ) {
    return false
  }

  const rowSum = prefixSum(grid.rowPercents)
  const colSum = prefixSum(grid.columnPercents)

  if (
    rowSum[grid.rows] !== MULTIPLIER ||
    colSum[grid.columns] !== MULTIPLIER
  ) {
    return false
  }

  return modelToZones(grid) !== null
}
