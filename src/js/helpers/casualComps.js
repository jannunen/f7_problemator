/**
 * Casual competitions: the ones climbers make for themselves and their friends.
 *
 * They are scored from ordinary ticks inside the competition's window, so
 * there is no score sheet to fill in; what the app needs is who is in, when it
 * runs, how it is scored and how to pass the link on. These helpers hold the
 * decisions, so the pages only draw them.
 */
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'

dayjs.extend(utc)

/** The backend stores competition times in UTC, as 'YYYY-MM-DD HH:mm:ss'. */
const SERVER_FORMAT = 'YYYY-MM-DD HH:mm:ss'

/**
 * Whether a competition payload is a casual one. The flag is a raw tinyint on
 * the backend, so it can arrive as true, 1 or "1" — and as "0", which plain
 * truthiness would read as casual and hand every organiser's competition the
 * wrong page.
 */
export function isCasualComp(comp) {
  const flag = comp?.casual
  return flag === true || flag === 1 || flag === '1'
}

/** 'upcoming' | 'running' | 'ended', from the competition's UTC window. */
export function casualStatus(comp, now = dayjs.utc()) {
  if (now.isBefore(dayjs.utc(comp.timespan_start))) return 'upcoming'
  if (now.isAfter(dayjs.utc(comp.timespan_end))) return 'ended'
  return 'running'
}

const ORDER = { running: 0, upcoming: 1, ended: 2 }

/**
 * Running first, the one ending soonest on top; then upcoming, the one
 * starting soonest on top; then ended, the latest on top. A new list: the
 * query's cached array is left as it came.
 */
export function sortMyCasualComps(comps, now = dayjs.utc()) {
  const at = (value) => dayjs.utc(value).valueOf()
  return [...comps]
    .map((comp) => ({ comp, status: casualStatus(comp, now) }))
    .sort((a, b) => {
      if (a.status !== b.status) return ORDER[a.status] - ORDER[b.status]
      if (a.status === 'running') return at(a.comp.timespan_end) - at(b.comp.timespan_end)
      if (a.status === 'upcoming') return at(a.comp.timespan_start) - at(b.comp.timespan_start)
      return at(b.comp.timespan_end) - at(a.comp.timespan_end)
    })
    .map(({ comp }) => comp)
}

/** How the climber is tied to a competition in their list: 'created' | 'joined' | 'invited'. */
export function casualRelation(comp) {
  if (comp.is_creator) return 'created'
  if (comp.joined) return 'joined'
  return 'invited'
}

const isWholePositive = (value) => /^\d+$/.test(String(value).trim()) && Number(value) >= 1

/** A flash bonus the backend accepts: 1.0-3.0, at most one decimal. */
const isFlashMultiplier = (value) => /^\d(\.\d)?$/.test(value) && Number(value) >= 1 && Number(value) <= 3

/** Best N tops the backend accepts: a whole number 1-100. */
const isBestN = (value) => isWholePositive(value) && Number(value) <= 100

/**
 * The create request from the form, or the reasons it can't be sent yet.
 * Returns `{ payload, errors }`: `payload` is null whenever `errors` is not
 * empty, and every problem is listed at once so the form can mark them all.
 *
 * `start` and `end` are the form's local 'YYYY-MM-DDTHH:mm' values; they go
 * out in UTC, which is what the backend compares ticks against.
 *
 * `grades` (`[{ id, score }]`) is only used to check that the lowest grade of
 * the range is not harder than the highest; the backend checks it too.
 */
export function buildCasualCompRequest(form, grades = []) {
  const errors = []
  const name = (form.name ?? '').trim()
  if (!name) errors.push('name_required')
  if (!form.gymids?.length) errors.push('gyms_required')

  const start = form.start ? dayjs(form.start) : null
  const end = form.end ? dayjs(form.end) : null
  if (!start?.isValid() || !end?.isValid()) errors.push('dates_required')
  else if (!end.isAfter(start)) errors.push('end_before_start')

  const invitees = form.invitees ?? []
  if (form.joinMode === 'invite' && invitees.length === 0) errors.push('invitees_required')

  const mostClimbs = form.scoring === 'elcap'
  const threshold = String(form.threshold ?? '').trim()
  if (mostClimbs && threshold !== '' && !isWholePositive(threshold)) errors.push('threshold_invalid')

  const gradeMin = form.gradeMin ?? null
  const gradeMax = form.gradeMax ?? null
  const scoreOf = (id) => grades.find((g) => Number(g.id) === Number(id))?.score
  if (gradeMin != null && gradeMax != null) {
    const low = scoreOf(gradeMin)
    const high = scoreOf(gradeMax)
    if (low != null && high != null && Number(low) > Number(high)) errors.push('grade_range_invalid')
  }

  const byGrade = form.scoring === 'grade_points'
  // A decimal comma is how most of our climbers write 1,5.
  const flashMultiplier = String(form.flashMultiplier ?? '').trim().replace(',', '.')
  const bestN = String(form.bestN ?? '').trim()
  if (byGrade && !isFlashMultiplier(flashMultiplier)) errors.push('flash_multiplier_invalid')
  if (byGrade && !form.everyTop && !isBestN(bestN)) errors.push('best_n_invalid')

  if (errors.length) return { payload: null, errors }

  const payload = {
    name,
    gymids: form.gymids,
    timespan_start: start.utc().format(SERVER_FORMAT),
    timespan_end: end.utc().format(SERVER_FORMAT),
    join_mode: form.joinMode,
    scoring_type: mostClimbs ? 'elcap' : byGrade ? 'grade_points' : 'existing',
  }
  if (mostClimbs) {
    payload.elcap_mode = form.elcapMode === 'day' ? 'day' : 'window'
    if (threshold !== '') payload.threshold = Number(threshold)
  }
  if (byGrade) {
    payload.flash_multiplier = Number(flashMultiplier)
    // null means every top counts; the key is always sent so the backend does not fall back to 10.
    payload.best_n = form.everyTop ? null : Number(bestN)
  }
  if (gradeMin != null) payload.grade_min_id = gradeMin
  if (gradeMax != null) payload.grade_max_id = gradeMax
  if (invitees.length) payload.invitees = invitees
  return { payload, errors: [] }
}

/** The message key for a failed create call. */
export function casualCreateError(error) {
  const response = error?.response
  if (response?.status === 422) {
    return response.data?.error === 'casual_comp_limit_reached' ? 'casual.limit_reached' : 'casual.create_invalid'
  }
  return 'casual.create_failed'
}

/**
 * What the viewer of a competition page can do: 'restricted' (an invite-only
 * competition they are not invited to), 'joined', or 'can_join'.
 */
export function casualJoinState(comp) {
  if (comp.restricted) return 'restricted'
  if (comp.participates) return 'joined'
  if (comp.join_mode !== 'invite' || comp.invited || comp.is_creator) return 'can_join'
  return 'restricted'
}

/**
 * How the competition is scored, as a message key, plus its settings:
 * `threshold`, the minimum number of routes a climber needs to be ranked
 * (most-climbs scoring only); `flashMultiplier` and `bestN` (points by grade
 * only; `bestN` null means every top counts). Settings a format lacks are null.
 */
export function scoringSummary(comp) {
  if (comp.tyyppi === 'grade_points') {
    const bestN = comp.best_n ?? null
    return {
      key: bestN == null ? 'casual.scoring_grade_every_explained' : 'casual.scoring_grade_explained',
      threshold: null,
      flashMultiplier: Number(comp.flash_multiplier ?? 1.2),
      bestN,
    }
  }
  if (comp.tyyppi !== 'elcap') return { key: 'casual.scoring_points_explained', threshold: null, flashMultiplier: null, bestN: null }
  const threshold = comp.pointsharing != null && comp.pointsharing !== '' ? Number(comp.pointsharing) : null
  const key = comp.elcap_mode === 'day' ? 'casual.scoring_best_day_explained' : 'casual.scoring_most_explained'
  return { key, threshold, flashMultiplier: null, bestN: null }
}

/**
 * The competition's grade range as a message key and its grade names, or null
 * when every grade counts.
 */
export function gradeRangeLabel(comp) {
  const min = comp.grade_min?.name ?? null
  const max = comp.grade_max?.name ?? null
  if (min == null && max == null) return null
  const key = min != null && max != null ? 'casual.grade_range_between' : min != null ? 'casual.grade_range_from' : 'casual.grade_range_up_to'
  return { key, params: { min, max } }
}

/** Whether logging the right number of tries matters (it decides flashes). */
export const usesTries = (comp) => comp.tyyppi === 'grade_points'

const pointsName = (row) => {
  if (row.climber?.etunimi != null) return `${row.climber.etunimi} ${row.climber.sukunimi ?? ''}`.trim()
  return row.climbername ?? ''
}

/**
 * The leaderboard as plain rows, whichever way the competition is scored:
 * `{ rank, climberId, name, routes, points, day, me }`. `points` is null for
 * most-climbs scoring, `day` is set only for its best-day mode.
 *
 * Points results come as categories (a casual competition has exactly one)
 * whose rows are keyed by climber and carry their own standing; most-climbs
 * results come as one list, already ranked. An empty category arrives from
 * PHP as `[]` rather than `{}`, and either reads as no rows.
 */
export function leaderboardRows(comp, data, climberId) {
  const results = data?.results
  if (!results) return []

  if (comp.tyyppi === 'elcap') {
    return (Array.isArray(results) ? results : []).map((row, i) => ({
      rank: i + 1,
      climberId: Number(row.climber_id),
      name: row.climber_name ?? '',
      routes: Number(row.problems_climbed ?? 0),
      points: null,
      day: row.completion_date ?? null,
      me: climberId != null && Number(row.climber_id) === Number(climberId),
    }))
  }

  const series = Array.isArray(results) ? results[0] : Object.values(results)[0]
  const rows = Object.values(series?.results ?? {})
  return rows
    .map((row) => {
      const id = Number(row.climber?.id ?? row.contid ?? row.id)
      return {
        rank: Number(row.standing),
        climberId: id,
        name: pointsName(row),
        routes: Number(row.amountTops ?? 0),
        points: row.points == null ? null : Number(row.points),
        day: null,
        me: climberId != null && id === Number(climberId),
      }
    })
    .sort((a, b) => a.rank - b.rank)
}
