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

// What the results table shows: only a response of the chosen view. The
// overall view (chosen null) is the envelope the parent polls; a chosen stage
// is its own response, else its own last response (a refetch in flight or
// failed), else null: the caller then says loading or failed, never showing
// another view's table under the chosen button.
export function shownResults(chosen, envelope, stageData, last) {
  if (chosen === null || chosen === undefined) return isStagedEnvelope(envelope) && envelope.view === 'overall' ? envelope : null
  const ofChosen = (d) => isStagedEnvelope(d) && d.view === 'stage' && d.stage?.id != null && String(d.stage.id) === String(chosen)
  if (ofChosen(stageData)) return stageData
  if (ofChosen(last)) return last
  return null
}

// The id of the "Overall" button in the results view.
export const OVERALL_CHIP = 'overall'

// What a tapped results button chooses: null is the overall view.
export function choiceFromChip(id) {
  return id === OVERALL_CHIP ? null : id
}

// The chosen stage's id, or null (overall) when nothing is chosen, the
// competition has fewer than two stages or the chosen stage is gone.
export function chosenStageId(choice, stages) {
  if (choice === null || choice === undefined || !Array.isArray(stages)) return null
  const valid = stages.filter((s) => s && s.id != null)
  if (valid.length < 2) return null
  return valid.find((s) => String(s.id) === String(choice))?.id ?? null
}

// The results buttons: Overall, then the stages by name only. No status, so a
// locked stage is not labelled "(closed)": that is scoring-screen wording.
export function resultChips(stages, overallLabel) {
  const list = Array.isArray(stages) ? stages.filter((s) => s && s.id != null) : []
  return [{ id: OVERALL_CHIP, name: overallLabel }, ...list.map((s) => ({ id: s.id, name: s.name }))]
}
