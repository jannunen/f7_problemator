// Pure helpers for the staged results envelope the backend answers for a
// competition with stages: {view, comp, stage, stages, columns, results}.
// A legacy results payload is never an envelope, so nothing here touches it.

const FALLBACK_COLUMNS = [
  { key: 'amountTops', label: 'Tops', kind: 'num' },
  { key: 'olympicPoints', label: 'Points', kind: 'score' },
]

const isObject = (v) => v !== null && typeof v === 'object'

export function isStagedEnvelope(data) {
  return isObject(data) && (data.view === 'overall' || data.view === 'stage') && Array.isArray(data.stages)
}

// A backend between slices sends no columns: Tops and Points (olympicPoints).
export function envelopeColumns(data) {
  const columns = Array.isArray(data?.columns)
    ? data.columns.filter((c) => isObject(c) && typeof c.key === 'string' && typeof c.label === 'string')
    : []
  return columns.length ? columns : FALLBACK_COLUMNS.map((c) => ({ ...c }))
}

// `results` is [] (an array) when nobody has a row yet.
export function envelopeCategories(data) {
  const results = data?.results
  if (!isObject(results) || Array.isArray(results)) return []
  return Object.keys(results)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => {
      const entry = results[key] ?? {}
      const rows = Array.isArray(entry.results) ? entry.results : (isObject(entry.results) ? Object.values(entry.results) : [])
      return { category: entry.category ?? null, rows }
    })
}

export function envelopeCell(row, column) {
  let value = row?.[column.key]
  if (column.key === 'score' && (value === null || value === undefined)) value = row?.olympicPoints
  if (value === null || value === undefined) return ''
  // olympicPoints is a running total of 0.1 deductions: 173.39999999999998.
  if (column.kind === 'score' && typeof value === 'number') return Math.round(value * 100) / 100
  return value
}

export function columnLabelKey(column) {
  switch (column?.key) {
    case 'amountTops': return 'results.tops'
    case 'amountCheckpoints': return 'results.checkpoints'
    case 'score':
    case 'olympicPoints':
    case 'points': return 'results.points'
    default: return null
  }
}

export function rowName(row) {
  if (row?.climber?.etunimi != null) return `${row.climber.etunimi} ${row.climber.sukunimi ?? ''}`.trim()
  return row?.climbername ?? ''
}

export function stageName(data, stageId) {
  if (stageId === null || stageId === undefined || !Array.isArray(data?.stages)) return ''
  const stage = data.stages.find((s) => s && String(s.id) === String(stageId))
  return stage?.name ?? ''
}

// What the results table shows. The overall view (chosen null) follows the
// envelope the parent polls; a chosen stage shows its own response once it is
// an envelope, and until then the last response shown (never an empty flash).
export function shownResults(chosen, envelope, stageData, last) {
  if (chosen === null || chosen === undefined) return envelope
  if (isStagedEnvelope(stageData)) return stageData
  return last ?? envelope
}
