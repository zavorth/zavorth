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
  let cumulative = 0

  for (let i = 0; i < list.length; i += 1) {
    cumulative += list[i]
    result.push(cumulative)
  }

  return result
}

function adjacentDifference(list: number[]): number[] {
  if (list.length <= 1) {
    return []
  }

  const result: number[] = []
  for (let i = 0; i < list.length - 1; i += 1) {
    result.push(list[i + 1] - list[i])
  }

  return result
}

function unique(list: number[]): number[] {
  const result: number[] = []
  if (list.length === 0) {
    return result
  }

  let previousItem = list[0]
  result.push(previousItem)

  for (let i = 1; i < list.length; i += 1) {
    if (list[i] !== previousItem) {
      previousItem = list[i]
      result.push(previousItem)
    }
  }

  return result
}

export function modelToZones(model: GridLayout): GridZone[] | null {
  const { rows, columns: cols, cellChildMap } = model
  let maximumZoneIndex = 0

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      maximumZoneIndex = Math.max(maximumZoneIndex, cellChildMap[r][c])
    }
  }

  const zoneCount = maximumZoneIndex + 1

  if (zoneCount > rows * cols) {
    return null
  }

  const cellTally = new Array<number>(zoneCount).fill(0)
  const rowStart = new Array<number>(zoneCount).fill(Number.MAX_SAFE_INTEGER)
  const rowEnd = new Array<number>(zoneCount).fill(0)
  const colStart = new Array<number>(zoneCount).fill(Number.MAX_SAFE_INTEGER)
  const colEnd = new Array<number>(zoneCount).fill(0)

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = cellChildMap[r][c]
      cellTally[idx] += 1
      rowStart[idx] = Math.min(rowStart[idx], r)
      colStart[idx] = Math.min(colStart[idx], c)
      rowEnd[idx] = Math.max(rowEnd[idx], r)
      colEnd[idx] = Math.max(colEnd[idx], c)
    }
  }

  for (let idx = 0; idx < zoneCount; idx += 1) {
    if (cellTally[idx] === 0) {
      return null
    }

    const expectedCells = (rowEnd[idx] - rowStart[idx] + 1) * (colEnd[idx] - colStart[idx] + 1)
    if (cellTally[idx] !== expectedCells) {
      return null
    }
  }

  if (
    model.rowPercents.length !== rows ||
    model.columnPercents.length !== cols ||
    model.rowPercents.some(x => x < 1) ||
    model.columnPercents.some(x => x < 1)
  ) {
    return null
  }

  const computedRowPrefixes = prefixSum(model.rowPercents)
  const computedColPrefixes = prefixSum(model.columnPercents)

  if (computedRowPrefixes[rows] !== MULTIPLIER || computedColPrefixes[cols] !== MULTIPLIER) {
    return null
  }

  const resultZones: GridZone[] = []
  for (let idx = 0; idx < zoneCount; idx += 1) {
    resultZones.push({
      bottom: computedRowPrefixes[rowEnd[idx] + 1],
      index: idx,
      left: computedColPrefixes[colStart[idx]],
      right: computedColPrefixes[colEnd[idx] + 1],
      top: computedRowPrefixes[rowStart[idx]]
    })
  }

  return resultZones
}

export function modelToResizers(model: GridLayout): GridResizer[] {
  const grid = model.cellChildMap
  const { rows, columns: cols } = model
  const detectedResizers: GridResizer[] = []

  for (let r = 1; r < rows; r += 1) {
    for (let startCol = 0; startCol < cols; ) {
      if (grid[r - 1][startCol] !== grid[r][startCol]) {
        let endCol = startCol

        while (endCol + 1 < cols && grid[r - 1][endCol + 1] !== grid[r][endCol + 1]) {
          endCol += 1
        }

        const positive: number[] = []
        const negative: number[] = []

        for (let c = startCol; c <= endCol; c += 1) {
          negative.push(grid[r - 1][c])
          positive.push(grid[r][c])
        }

        detectedResizers.push({
          negativeSideIndices: unique(negative),
          orientation: 'horizontal',
          positiveSideIndices: unique(positive)
        })

        startCol = endCol + 1
      } else {
        startCol += 1
      }
    }
  }

  for (let c = 1; c < cols; c += 1) {
    for (let startRow = 0; startRow < rows; ) {
      if (grid[startRow][c - 1] !== grid[startRow][c]) {
        let endRow = startRow

        while (endRow + 1 < rows && grid[endRow + 1][c - 1] !== grid[endRow + 1][c]) {
          endRow += 1
        }

        const positive: number[] = []
        const negative: number[] = []

        for (let r = startRow; r <= endRow; r += 1) {
          negative.push(grid[r][c - 1])
          positive.push(grid[r][c])
        }

        detectedResizers.push({
          negativeSideIndices: unique(negative),
          orientation: 'vertical',
          positiveSideIndices: unique(positive)
        })

        startRow = endRow + 1
      } else {
        startRow += 1
      }
    }
  }

  return detectedResizers
}

export function zonesToModel(zones: GridZone[]): GridLayout {
  const uniqueXCoordinates = [...new Set(zones.flatMap(z => [z.left, z.right]))].sort((a, b) => a - b)
  const uniqueYCoordinates = [...new Set(zones.flatMap(z => [z.top, z.bottom]))].sort((a, b) => a - b)

  const rowCount = uniqueYCoordinates.length - 1
  const colCount = uniqueXCoordinates.length - 1

  const generatedModel: GridLayout = {
    cellChildMap: Array.from({ length: rowCount }, () => new Array<number>(colCount).fill(0)),
    columnPercents: adjacentDifference(uniqueXCoordinates),
    columns: colCount,
    rowPercents: adjacentDifference(uniqueYCoordinates),
    rows: rowCount
  }

  for (let i = 0; i < zones.length; i += 1) {
    const zone = zones[i]
    const rStart = uniqueYCoordinates.indexOf(zone.top)
    const rEnd = uniqueYCoordinates.indexOf(zone.bottom)
    const cStart = uniqueXCoordinates.indexOf(zone.left)
    const cEnd = uniqueXCoordinates.indexOf(zone.right)

    for (let r = rStart; r < rEnd; r += 1) {
      for (let c = cStart; c < cEnd; c += 1) {
        generatedModel.cellChildMap[r][c] = i
      }
    }
  }

  return generatedModel
}

function computeClosure(zones: GridZone[], indices: number[]): { indices: number[]; zone: GridZone } {
  let boundLeft = Number.MAX_SAFE_INTEGER
  let boundRight = Number.MIN_SAFE_INTEGER
  let boundTop = Number.MAX_SAFE_INTEGER
  let boundBottom = Number.MIN_SAFE_INTEGER

  if (indices.length === 0) {
    return { indices: [], zone: { bottom: boundBottom, index: -1, left: boundLeft, right: boundRight, top: boundTop } }
  }

  const expandBoundingBox = (z: GridZone) => {
    boundLeft = Math.min(boundLeft, z.left)
    boundRight = Math.max(boundRight, z.right)
    boundTop = Math.min(boundTop, z.top)
    boundBottom = Math.max(boundBottom, z.bottom)
  }

  for (let i = 0; i < indices.length; i += 1) {
    expandBoundingBox(zones[indices[i]])
  }

  let hasIncompleteIntersect = true

  while (hasIncompleteIntersect) {
    hasIncompleteIntersect = false

    for (let zIdx = 0; zIdx < zones.length; zIdx += 1) {
      const currentZone = zones[zIdx]
      const totalArea = (currentZone.bottom - currentZone.top) * (currentZone.right - currentZone.left)

      const intersectedLeft = Math.max(boundLeft, currentZone.left)
      const intersectedRight = Math.min(boundRight, currentZone.right)
      const intersectedTop = Math.max(boundTop, currentZone.top)
      const intersectedBottom = Math.min(boundBottom, currentZone.bottom)

      const overlapArea =
        Math.max(0, intersectedBottom - intersectedTop) * Math.max(0, intersectedRight - intersectedLeft)

      if (overlapArea !== 0 && overlapArea !== totalArea) {
        expandBoundingBox(currentZone)
        hasIncompleteIntersect = true
      }
    }
  }

  const containedIndices = zones
    .filter(
      z => boundLeft <= z.left && z.right <= boundRight && boundTop <= z.top && z.bottom <= boundBottom
    )
    .map(z => z.index)

  return {
    indices: containedIndices,
    zone: { bottom: boundBottom, index: -1, left: boundLeft, right: boundRight, top: boundTop }
  }
}

export function mergeClosureIndices(model: GridLayout, indices: number[]): number[] {
  const activeZones = modelToZones(model)
  return activeZones ? computeClosure(activeZones, indices).indices : []
}

export function doMerge(model: GridLayout, indices: number[]): GridLayout {
  if (indices.length === 0) {
    return model
  }

  const activeZones = modelToZones(model)
  if (!activeZones) {
    return model
  }

  const minIndex = Math.min(...indices)
  const closureResult = computeClosure(activeZones, indices)
  const closureLookup = new Set(closureResult.indices)

  const survivingZones = activeZones.filter(z => !closureLookup.has(z.index))
  survivingZones.splice(minIndex, 0, closureResult.zone)

  return zonesToModel(survivingZones)
}

export function canSplit(
  model: GridLayout,
  zoneIndex: number,
  position: number,
  orientation: 'horizontal' | 'vertical'
): boolean {
  const currentZones = modelToZones(model)
  if (!currentZones || !currentZones[zoneIndex]) {
    return false
  }

  const targetZone = currentZones[zoneIndex]

  if (orientation === 'horizontal') {
    return targetZone.top + MIN_ZONE_SIZE <= position && position <= targetZone.bottom - MIN_ZONE_SIZE
  }

  return targetZone.left + MIN_ZONE_SIZE <= position && position <= targetZone.right - MIN_ZONE_SIZE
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

  const activeZones = modelToZones(model)!
  const targetZone = activeZones[zoneIndex]
  const zoneFirst = { ...targetZone }
  const zoneSecond = { ...targetZone }

  activeZones.splice(zoneIndex, 1)

  if (orientation === 'horizontal') {
    zoneFirst.bottom = position
    zoneSecond.top = position
  } else {
    zoneFirst.right = position
    zoneSecond.left = position
  }

  activeZones.splice(zoneIndex, 0, zoneFirst)
  activeZones.splice(zoneIndex + 1, 0, zoneSecond)

  return zonesToModel(activeZones)
}

export function canDrag(model: GridLayout, resizerIndex: number, delta: number): boolean {
  const activeZones = modelToZones(model)
  const activeResizers = modelToResizers(model)
  const targetResizer = activeResizers[resizerIndex]

  if (!activeZones || !targetResizer) {
    return false
  }

  const measureZone = (idx: number) => {
    const z = activeZones[idx]
    return targetResizer.orientation === 'vertical' ? z.right - z.left : z.bottom - z.top
  }

  for (let i = 0; i < targetResizer.positiveSideIndices.length; i += 1) {
    const pIdx = targetResizer.positiveSideIndices[i]
    if (measureZone(pIdx) - delta < MIN_ZONE_SIZE) {
      return false
    }
  }

  for (let i = 0; i < targetResizer.negativeSideIndices.length; i += 1) {
    const nIdx = targetResizer.negativeSideIndices[i]
    if (measureZone(nIdx) + delta < MIN_ZONE_SIZE) {
      return false
    }
  }

  return true
}

export function dragResizer(model: GridLayout, resizerIndex: number, delta: number): GridLayout {
  if (!canDrag(model, resizerIndex, delta)) {
    return model
  }

  const zonesList = modelToZones(model)!
  const currentResizer = modelToResizers(model)[resizerIndex]

  for (let i = 0; i < currentResizer.positiveSideIndices.length; i += 1) {
    const z = zonesList[currentResizer.positiveSideIndices[i]]
    if (currentResizer.orientation === 'horizontal') {
      z.top += delta
    } else {
      z.left += delta
    }
  }

  for (let i = 0; i < currentResizer.negativeSideIndices.length; i += 1) {
    const z = zonesList[currentResizer.negativeSideIndices[i]]
    if (currentResizer.orientation === 'horizontal') {
      z.bottom += delta
    } else {
      z.right += delta
    }
  }

  return zonesToModel(zonesList)
}

function generateEqualTrackShares(trackCount: number): number[] {
  const shares: number[] = []

  for (let i = 0; i < trackCount; i += 1) {
    shares.push(
      Math.floor((MULTIPLIER * (i + 1)) / trackCount) - Math.floor((MULTIPLIER * i) / trackCount)
    )
  }

  return shares
}

export function initColumns(count: number): GridLayout {
  return {
    cellChildMap: [Array.from({ length: count }, (_, i) => i)],
    columnPercents: generateEqualTrackShares(count),
    columns: count,
    rowPercents: [MULTIPLIER],
    rows: 1
  }
}

export function initRows(count: number): GridLayout {
  return {
    cellChildMap: Array.from({ length: count }, (_, i) => [i]),
    columnPercents: [MULTIPLIER],
    columns: 1,
    rowPercents: generateEqualTrackShares(count),
    rows: count
  }
}

export function initGrid(zoneCount: number): GridLayout {
  let rows = 1

  while (Math.floor(zoneCount / rows) >= rows) {
    rows += 1
  }

  rows -= 1
  let cols = Math.floor(zoneCount / rows)

  if (zoneCount % rows !== 0) {
    cols += 1
  }

  const generatedGrid: GridLayout = {
    cellChildMap: Array.from({ length: rows }, () => new Array<number>(cols).fill(0)),
    columnPercents: generateEqualTrackShares(cols),
    columns: cols,
    rowPercents: generateEqualTrackShares(rows),
    rows
  }

  let indexTracker = 0

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      generatedGrid.cellChildMap[r][c] = indexTracker
      indexTracker += 1

      if (indexTracker === zoneCount) {
        indexTracker -= 1
      }
    }
  }

  return generatedGrid
}

export function initPriorityGrid(zoneCount: number): GridLayout {
  if (zoneCount === 2) {
    return {
      cellChildMap: [[0, 1]],
      columnPercents: [6667, 3333],
      columns: 2,
      rowPercents: [MULTIPLIER],
      rows: 1
    }
  }

  if (zoneCount === 3) {
    return {
      cellChildMap: [[0, 1, 2]],
      columnPercents: [2500, 5000, 2500],
      columns: 3,
      rowPercents: [MULTIPLIER],
      rows: 1
    }
  }

  return initGrid(zoneCount)
}

export function isGridValid(model: unknown): model is GridLayout {
  if (!model || typeof model !== 'object') {
    return false
  }

  const m = model as GridLayout

  if (typeof m.rows !== 'number' || typeof m.columns !== 'number' || m.rows <= 0 || m.columns <= 0) {
    return false
  }

  if (
    !Array.isArray(m.rowPercents) ||
    !Array.isArray(m.columnPercents) ||
    m.rowPercents.length !== m.rows ||
    m.columnPercents.length !== m.columns ||
    m.rowPercents.some(x => typeof x !== 'number' || x < 1) ||
    m.columnPercents.some(x => typeof x !== 'number' || x < 1)
  ) {
    return false
  }

  if (
    !Array.isArray(m.cellChildMap) ||
    m.cellChildMap.length !== m.rows ||
    m.cellChildMap.some(r => !Array.isArray(r) || r.length !== m.columns || r.some(c => typeof c !== 'number'))
  ) {
    return false
  }

  const rowSums = prefixSum(m.rowPercents)
  const colSums = prefixSum(m.columnPercents)

  if (rowSums[m.rows] !== MULTIPLIER || colSums[m.columns] !== MULTIPLIER) {
    return false
  }

  return modelToZones(m) !== null
}
