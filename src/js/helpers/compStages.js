// Pure helpers for competitions with stages. Everything is inert (empty list,
// null, input returned unchanged) for a competition without two or more stages
// or served by an older backend. Ids are compared as strings. Routes may be
// virtual, so nothing here assumes a colour, tag or grade.

const same = (a, b) => a != null && b != null && String(a) === String(b)

export function compStageList(comp) {
  const stages = comp?.stages
  if (!Array.isArray(stages)) return []
  const valid = stages.filter((s) => s && typeof s === 'object' && s.id != null)
  if (valid.length < 2) return []
  return [...valid].sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || Number(a.id) - Number(b.id) || String(a.id).localeCompare(String(b.id)))
}

export function defaultStageId(comp) {
  const list = compStageList(comp)
  if (!list.length) return null
  const current = list.find((s) => same(s.id, comp.current_stage_id))
  if (current) return current.id
  const open = list.find((s) => s.status !== 'locked')
  return (open ?? list[list.length - 1]).id
}

export function problemStageId(problem, list) {
  const id = problem?.pivot?.stage_id
  return id !== null && id !== undefined ? id : (list[0]?.id ?? null)
}

// What a stage chip emits when tapped.
export function selectEmit(emit, stage) {
  emit('update:modelValue', stage.id)
}

export function problemsOfStage(problems, list, stageId) {
  if (!list.length || stageId === null || stageId === undefined) return problems
  return problems.filter((p) => same(problemStageId(p, list), stageId))
}

export function isInStage(comp, stageId) {
  if (!Array.isArray(comp?.my_stage_ids)) return true
  return comp.my_stage_ids.some((id) => same(id, stageId))
}

export function judgeStageBlock(comp, stageId) {
  const stage = compStageList(comp).find((s) => same(s.id, stageId))
  return stage && stage.status === 'locked' ? 'locked' : null
}

export function stageBlock(comp, stageId) {
  const locked = judgeStageBlock(comp, stageId)
  if (locked) return locked
  if (!compStageList(comp).some((s) => same(s.id, stageId))) return null
  return isInStage(comp, stageId) ? null : 'not_in_stage'
}

export function blockMessageKey(block) {
  if (block === 'locked') return 'stages.stage_closed'
  if (block === 'not_in_stage') return 'stages.not_in_stage'
  return null
}

export function stageRefusal(error) {
  if (error?.response?.status !== 422) return null
  const data = error.response.data
  const code = data?.error
  if (code !== 'stage_locked' && code !== 'not_in_stage') return null
  return { reason: code, stageId: data.stage_id ?? null, problemId: data.problemid ?? null }
}

export function refusalMessageKey(refusal, { judge = false } = {}) {
  if (refusal?.reason === 'stage_locked') return 'stages.refused_locked'
  return judge ? 'stages.contender_not_in_stage' : 'stages.refused_not_in_stage'
}

export function stageEntrants(comp, stageId, contenders) {
  const entries = comp?.stage_entries?.[stageId]
  if (!Array.isArray(entries)) return contenders
  const ids = new Set(entries.map((e) => String(e.contender_id)))
  return contenders.filter((c) => ids.has(String(c.id)))
}

export function entryCategoryId(comp, stageId, climberId, fallback) {
  const entries = comp?.stage_entries?.[stageId]
  if (!Array.isArray(entries)) return fallback
  const mine = entries.find((e) => same(e.contender_id, climberId))
  return mine ? mine.category_id : fallback
}

export function routeStatTotals(routeStats, problemStats, categoryId) {
  const perProblem = problemStats?.participants !== undefined && problemStats?.participants !== null
  const total = problemStats?.participants ?? routeStats?.total_participants ?? 0
  if (categoryId === null || categoryId === undefined) return { total, category: null }
  // A route with its own entrants (a stage's) is measured only against them.
  const category = perProblem
    ? (problemStats.participants_by_category?.[categoryId] ?? 0)
    : (routeStats?.participants_by_category?.[categoryId] ?? 0)
  return { total, category }
}

// A judge's typed route numbers ("1, 2" or "1 2") resolved inside the chosen
// stage, as the request body of the gated add_ascent route (routeid as an
// array is taken there as problem ids). Null without stages: the caller then
// keeps today's path. unknown: the numbers that are no route of this stage.
export function judgeAddPayload({ comp, stages, stageId, contender, numbersText, triesTop, triesBonus }) {
  if (!Array.isArray(stages) || !stages.length) return null
  const routes = problemsOfStage(comp?.problems ?? [], stages, stageId)
  const routeid = []
  const unknown = []
  for (const num of String(numbersText ?? '').split(/[\s,]+/).filter((n) => n !== '')) {
    const hit = routes.find((p) => String(p?.pivot?.num) === num)
    if (!hit) {
      if (!unknown.includes(num)) unknown.push(num)
    } else if (!routeid.includes(hit.id)) {
      routeid.push(hit.id)
    }
  }
  return {
    payload: { comp_id: comp.id, contender, routeid, tries_top: triesTop, tries_bonus: triesBonus },
    unknown,
  }
}

// A contender's ascent rows (competitionAscents: each carries the route's
// stage_id, null = the first stage) of the chosen stage only. Unchanged
// without stages.
export function ascentsOfStage(rows, stages, stageId) {
  if (!Array.isArray(rows)) return []
  if (!Array.isArray(stages) || !stages.length || stageId === null || stageId === undefined) return rows
  return rows.filter((r) => same(r?.stage_id ?? stages[0]?.id, stageId))
}
