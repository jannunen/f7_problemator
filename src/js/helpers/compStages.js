// Pure helpers for competitions with stages. Everything is inert (empty list,
// null, input returned unchanged) for a competition without two or more stages
// or served by an older backend. Ids are compared as strings. Routes may be
// virtual, so nothing here assumes a colour, tag or grade.

const same = (a, b) => a != null && b != null && String(a) === String(b)
const sameOrBothNullish = (a, b) => (a == null && b == null) || same(a, b)

// Whether a judging write's response still belongs on screen: false once the
// chosen stage or contender changed while the write was in flight, so the
// caller must discard it instead of showing another stage's or contender's
// ascents under the current one.
export function judgingResponseStillApplies(requested, current) {
  return sameOrBothNullish(requested?.stageId, current?.stageId) && sameOrBothNullish(requested?.contid, current?.contid)
}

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
  return { reason: code, stageId: data.stage_id ?? null, stageName: data.stage_name ?? null, problemId: data.problemid ?? null }
}

// True when a stage refusal names a stage that is none of this screen's own
// `stages` (a route shared with another competition, refused by ITS stage
// gate): the generic "this stage is closed" would then read as if it were
// about the stage the climber/judge is actually looking at. A refusal that
// names no stage at all is never called foreign — there is nothing to compare.
export function isForeignStageRefusal(refusal, stages) {
  if (refusal?.stageId == null) return false
  const list = Array.isArray(stages) ? stages : []
  return !list.some((s) => s && same(s.id, refusal.stageId))
}

// `stages`: this screen's own stage list (comp.stages / props.stages), used
// only to detect a foreign refusal (above); passing none keeps today's text.
export function refusalMessageKey(refusal, { judge = false, stages } = {}) {
  // A caller that passes no `stages` at all opts out of the foreign check
  // (today's plain text); one that passes an array, even empty, means it
  // and wants an unmatched stage id named.
  const foreign = Array.isArray(stages) && isForeignStageRefusal(refusal, stages) && !!refusal?.stageName
  if (refusal?.reason === 'stage_locked') return foreign ? 'stages.refused_locked_foreign' : 'stages.refused_locked'
  const key = judge ? 'stages.contender_not_in_stage' : 'stages.refused_not_in_stage'
  return foreign ? `${key}_foreign` : key
}

// Interpolation params for the `_foreign` message keys above; harmless to
// pass alongside the plain keys too (vue-i18n ignores unused params).
export function refusalMessageParams(refusal) {
  return { stage: refusal?.stageName ?? '' }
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
  // The first stage holds one entry per (contender, category): a contender in
  // several categories is judged in their own (the fallback serieid) if they
  // have an entry there, else in the first.
  const mine = entries.filter((e) => same(e.contender_id, climberId))
  if (!mine.length) return fallback
  return (mine.find((e) => same(e.category_id, fallback)) ?? mine[0]).category_id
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

// A span wider than this is left intact as one token (reported unknown as
// typed) rather than iterated: a typo like "1-999999" must not be expanded.
const MAX_RANGE_SPAN = 200

// A token typed between separators: a plain number as-is, or "a-b" (either
// order) expanded to every number from a to b inclusive.
function expandNumberToken(token) {
  const m = /^(\d+)-(\d+)$/.exec(token)
  if (!m) return [token]
  const lo = Math.min(Number(m[1]), Number(m[2]))
  const hi = Math.max(Number(m[1]), Number(m[2]))
  if (hi - lo > MAX_RANGE_SPAN) return [token]
  const nums = []
  for (let n = lo; n <= hi; n++) nums.push(String(n))
  return nums
}

// A judge's typed route numbers ("1, 2", "1 2", or a hyphenated range like
// "3-8") resolved inside the chosen stage, as the request body of the gated
// add_ascent route (routeid as an array is taken there as problem ids). Null
// without stages: the caller then keeps today's path. unknown: the numbers
// that are no route of this stage.
export function judgeAddPayload({ comp, stages, stageId, contender, numbersText, triesTop, triesBonus }) {
  if (!Array.isArray(stages) || !stages.length) return null
  const routes = problemsOfStage(comp?.problems ?? [], stages, stageId)
  const routeid = []
  const unknown = []
  for (const token of String(numbersText ?? '').split(/[\s,]+/).filter((n) => n !== '')) {
    for (const num of expandNumberToken(token)) {
      const hit = routes.find((p) => String(p?.pivot?.num) === num)
      if (!hit) {
        if (!unknown.includes(num)) unknown.push(num)
      } else if (!routeid.includes(hit.id)) {
        routeid.push(hit.id)
      }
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

// The add handler's one decision. 'legacy': no stages, today's legacy host
// path. 'toast_unknown': some typed number is no route of the stage, nothing
// is sent. 'empty': nothing but separators. 'post': the gated request body.
export function judgeSubmit(args) {
  const staged = judgeAddPayload(args)
  if (staged === null) return { action: 'legacy' }
  if (staged.unknown.length > 0) return { action: 'toast_unknown', unknown: staged.unknown }
  if (staged.payload.routeid.length === 0) return { action: 'empty' }
  return { action: 'post', payload: staged.payload }
}

// The sport sheet's route list with stages: the stage's routes, and once a
// contender is chosen only those open to their category in this stage. A
// route bound to no category (null or 0, as the backend reads it) is open to
// every category.
export function sportRoutesFor(comp, stages, stageId, climber) {
  const routes = problemsOfStage(comp?.problems ?? [], stages, stageId)
  if (climber == null) return routes
  const category = entryCategoryId(comp, stageId, climber.id, climber.serieid)
  return routes.filter((p) => {
    if (p?.pivot == null) return true
    const bind = p.pivot.bind_to_category
    return bind == null || Number(bind) === 0 || String(bind) === String(category)
  })
}

// What a judge's sheet clears when the chosen stage changes: always the
// chosen routes; the contender (by contid, or the picked hit) unless they are
// an entrant of the new stage.
export function stageSwitchReset(comp, newStageId, { contid, selected }) {
  const id = contid !== null && contid !== undefined && contid !== '' ? contid : selected?.id
  if (id === null || id === undefined) return { clearRoutes: true, clearContender: false }
  return { clearRoutes: true, clearContender: stageEntrants(comp, newStageId, [{ id }]).length === 0 }
}

// How often a competition page reads the competition again: only one with
// stages is polled (its stages close, its current stage moves on, finalists
// are entered while the page is open). Without stages: no polling, as today.
export const STAGE_POLL_MS = 45000
export function stagePollInterval(comp) {
  return compStageList(comp).length > 0 ? STAGE_POLL_MS : false
}

// TanStack Query v5 `refetchInterval` callback: v5 passes the query, whose
// cached competition is `query.state.data`.
export function refetchWhileStaged(query) {
  return stagePollInterval(query?.state?.data)
}
