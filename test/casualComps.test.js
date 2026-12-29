import { describe, it, expect } from 'vitest'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import {
  casualStatus,
  sortMyCasualComps,
  casualRelation,
  buildCasualCompRequest,
  casualCreateError,
  casualJoinState,
  scoringSummary,
  leaderboardRows,
  isCasualComp,
  gradeRangeLabel,
  usesTries,
} from '../src/js/helpers/casualComps.js'

dayjs.extend(utc)

const NOW = dayjs.utc('2026-12-28 12:00:00')
const comp = (over = {}) => ({
  id: 1,
  name: 'Session',
  timespan_start: '2026-12-27 10:00:00',
  timespan_end: '2026-12-30 20:00:00',
  join_mode: 'open',
  tyyppi: 'variable_points',
  is_creator: false,
  joined: false,
  invited: false,
  ...over,
})

describe('casualStatus', () => {
  it('reads the window in UTC', () => {
    expect(casualStatus(comp(), NOW)).toBe('running')
    expect(casualStatus(comp({ timespan_start: '2026-12-28 12:00:01' }), NOW)).toBe('upcoming')
    expect(casualStatus(comp({ timespan_end: '2026-12-28 11:59:59' }), NOW)).toBe('ended')
  })
})

describe('sortMyCasualComps', () => {
  it('puts running first (ending soonest), then upcoming (starting soonest), then ended (latest first)', () => {
    const list = [
      comp({ id: 1, timespan_start: '2026-12-01 00:00:00', timespan_end: '2026-12-02 00:00:00' }), // ended earlier
      comp({ id: 2, timespan_start: '2027-01-10 00:00:00', timespan_end: '2027-01-11 00:00:00' }), // upcoming later
      comp({ id: 3, timespan_start: '2026-12-27 00:00:00', timespan_end: '2027-01-05 00:00:00' }), // running, ends later
      comp({ id: 4, timespan_start: '2026-12-20 00:00:00', timespan_end: '2026-12-21 00:00:00' }), // ended later
      comp({ id: 5, timespan_start: '2027-01-02 00:00:00', timespan_end: '2027-01-03 00:00:00' }), // upcoming sooner
      comp({ id: 6, timespan_start: '2026-12-28 00:00:00', timespan_end: '2026-12-29 00:00:00' }), // running, ends sooner
    ]
    expect(sortMyCasualComps(list, NOW).map((c) => c.id)).toEqual([6, 3, 5, 2, 4, 1])
  })

  it('does not change the list it is given', () => {
    const list = [comp({ id: 2 }), comp({ id: 1, timespan_end: '2026-12-28 13:00:00' })]
    sortMyCasualComps(list, NOW)
    expect(list.map((c) => c.id)).toEqual([2, 1])
  })
})

describe('casualRelation', () => {
  it('names the strongest tie', () => {
    expect(casualRelation(comp({ is_creator: true, joined: true }))).toBe('created')
    expect(casualRelation(comp({ joined: true, invited: true }))).toBe('joined')
    expect(casualRelation(comp({ invited: true }))).toBe('invited')
  })
})

describe('buildCasualCompRequest', () => {
  const form = (over = {}) => ({
    name: '  Weekend send-off  ',
    gymids: [7],
    start: '2026-12-28T18:00',
    end: '2027-01-04T18:00',
    joinMode: 'open',
    scoring: 'existing',
    elcapMode: 'window',
    threshold: '',
    invitees: [],
    ...over,
  })

  it('builds the request with the times in UTC and nothing scoring does not use', () => {
    const { payload, errors } = buildCasualCompRequest(form())
    expect(errors).toEqual([])
    expect(payload).toEqual({
      name: 'Weekend send-off',
      gymids: [7],
      timespan_start: dayjs('2026-12-28T18:00').utc().format('YYYY-MM-DD HH:mm:ss'),
      timespan_end: dayjs('2027-01-04T18:00').utc().format('YYYY-MM-DD HH:mm:ss'),
      join_mode: 'open',
      scoring_type: 'existing',
    })
  })

  it('sends most-climbs settings only for that scoring', () => {
    const { payload } = buildCasualCompRequest(form({ scoring: 'elcap', elcapMode: 'day', threshold: '12' }))
    expect(payload).toMatchObject({ scoring_type: 'elcap', elcap_mode: 'day', threshold: 12 })
    const noThreshold = buildCasualCompRequest(form({ scoring: 'elcap', threshold: '' })).payload
    expect(noThreshold).not.toHaveProperty('threshold')
    expect(noThreshold.elcap_mode).toBe('window')
  })

  it('sends invitees when there are any, whatever the join mode', () => {
    expect(buildCasualCompRequest(form({ invitees: [3, 4] })).payload.invitees).toEqual([3, 4])
    expect(buildCasualCompRequest(form({ joinMode: 'invite', invitees: [3] })).payload).toMatchObject({ join_mode: 'invite', invitees: [3] })
  })

  it('lists every problem at once', () => {
    const { payload, errors } = buildCasualCompRequest(
      form({ name: ' ', gymids: [], end: '2026-12-28T17:00', joinMode: 'invite', scoring: 'elcap', threshold: '0' })
    )
    expect(payload).toBeNull()
    expect(errors).toEqual(['name_required', 'gyms_required', 'end_before_start', 'invitees_required', 'threshold_invalid'])
  })

  it('rejects a threshold that is not a whole number', () => {
    expect(buildCasualCompRequest(form({ scoring: 'elcap', threshold: '2.5' })).errors).toEqual(['threshold_invalid'])
  })

  it('ignores a bad threshold when scoring by points', () => {
    expect(buildCasualCompRequest(form({ scoring: 'existing', threshold: 'abc' })).errors).toEqual([])
  })

  it('needs both dates', () => {
    expect(buildCasualCompRequest(form({ start: '' })).errors).toEqual(['dates_required'])
  })

  const byGrade = (over = {}) => form({ scoring: 'grade_points', flashMultiplier: '1.2', bestN: '10', everyTop: false, ...over })

  it('builds a points-by-grade request with its settings', () => {
    const { payload, errors } = buildCasualCompRequest(byGrade({ flashMultiplier: '1.5', bestN: '5' }))
    expect(errors).toEqual([])
    expect(payload).toMatchObject({ scoring_type: 'grade_points', flash_multiplier: 1.5, best_n: 5 })
    expect(payload).not.toHaveProperty('elcap_mode')
  })

  it('sends best_n null for every top', () => {
    const { payload } = buildCasualCompRequest(byGrade({ everyTop: true, bestN: 'nonsense' }))
    expect('best_n' in payload).toBe(true)
    expect(payload.best_n).toBeNull()
  })

  it('sends the grade range for any format', () => {
    expect(buildCasualCompRequest(form({ scoring: 'elcap', gradeMin: 3, gradeMax: 5 })).payload).toMatchObject({ grade_min_id: 3, grade_max_id: 5 })
    expect(buildCasualCompRequest(byGrade({ gradeMax: 5 })).payload).toMatchObject({ grade_max_id: 5 })
    const none = buildCasualCompRequest(form({ scoring: 'elcap', gradeMin: null, gradeMax: null })).payload
    expect(none).not.toHaveProperty('grade_min_id')
    expect(none).not.toHaveProperty('grade_max_id')
  })

  it('refuses a range whose lowest is harder', () => {
    const grades = [{ id: 3, score: 700 }, { id: 5, score: 400 }]
    const { payload, errors } = buildCasualCompRequest(form({ gradeMin: 3, gradeMax: 5 }), grades)
    expect(payload).toBeNull()
    expect(errors).toEqual(['grade_range_invalid'])
    expect(buildCasualCompRequest(form({ gradeMin: 5, gradeMax: 3 }), grades).errors).toEqual([])
    expect(buildCasualCompRequest(form({ gradeMin: 3, gradeMax: 3 }), grades).errors).toEqual([])
  })

  it('checks the flash bonus and best N only for points by grade', () => {
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '3.5' })).errors).toEqual(['flash_multiplier_invalid'])
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '1.25' })).errors).toEqual(['flash_multiplier_invalid'])
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '0.9' })).errors).toEqual(['flash_multiplier_invalid'])
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '' })).errors).toEqual(['flash_multiplier_invalid'])
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '3' })).errors).toEqual([])
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '1.0' })).errors).toEqual([])
    expect(buildCasualCompRequest(byGrade({ bestN: '0' })).errors).toEqual(['best_n_invalid'])
    expect(buildCasualCompRequest(byGrade({ bestN: '101' })).errors).toEqual(['best_n_invalid'])
    expect(buildCasualCompRequest(byGrade({ bestN: '2.5' })).errors).toEqual(['best_n_invalid'])
    expect(buildCasualCompRequest(byGrade({ bestN: '100' })).errors).toEqual([])

    const points = buildCasualCompRequest(form({ scoring: 'existing', flashMultiplier: '3.5', bestN: '0' }))
    expect(points.errors).toEqual([])
    expect(points.payload).not.toHaveProperty('flash_multiplier')
    expect(points.payload).not.toHaveProperty('best_n')
  })

  it('accepts a decimal comma in the flash bonus', () => {
    const { payload, errors } = buildCasualCompRequest(byGrade({ flashMultiplier: '1,5' }))
    expect(errors).toEqual([])
    expect(payload.flash_multiplier).toBe(1.5)
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: ' 2,0 ' })).payload.flash_multiplier).toBe(2)
    expect(buildCasualCompRequest(byGrade({ flashMultiplier: '1,25' })).errors).toEqual(['flash_multiplier_invalid'])
  })

  it('lists the new problems after the old ones', () => {
    const grades = [{ id: 3, score: 700 }, { id: 5, score: 400 }]
    const { errors } = buildCasualCompRequest(byGrade({ name: '', gradeMin: 3, gradeMax: 5, flashMultiplier: '9', bestN: '0' }), grades)
    expect(errors).toEqual(['name_required', 'grade_range_invalid', 'flash_multiplier_invalid', 'best_n_invalid'])
  })
})

describe('casualCreateError', () => {
  it('tells the monthly limit apart from other refusals', () => {
    const limit = { response: { status: 422, data: { error: 'casual_comp_limit_reached' } } }
    expect(casualCreateError(limit)).toBe('casual.limit_reached')
    const invalid = { response: { status: 422, data: { message: 'The given data was invalid.', errors: { name: ['x'] } } } }
    expect(casualCreateError(invalid)).toBe('casual.create_invalid')
    expect(casualCreateError({ response: { status: 500 } })).toBe('casual.create_failed')
    expect(casualCreateError(new Error('Network Error'))).toBe('casual.create_failed')
  })
})

describe('casualJoinState', () => {
  it('says what the viewer can do', () => {
    expect(casualJoinState(comp({ restricted: true }))).toBe('restricted')
    expect(casualJoinState(comp({ participates: { id: 3 } }))).toBe('joined')
    expect(casualJoinState(comp({ join_mode: 'open', participates: false }))).toBe('can_join')
    expect(casualJoinState(comp({ join_mode: 'invite', invited: true, participates: false }))).toBe('can_join')
    expect(casualJoinState(comp({ join_mode: 'invite', is_creator: true, participates: false }))).toBe('can_join')
    expect(casualJoinState(comp({ join_mode: 'invite', participates: false }))).toBe('restricted')
  })
})

describe('scoringSummary', () => {
  it('picks the explanation and keeps the threshold', () => {
    expect(scoringSummary(comp({ tyyppi: 'variable_points' }))).toEqual({ key: 'casual.scoring_points_explained', threshold: null, flashMultiplier: null, bestN: null })
    expect(scoringSummary(comp({ tyyppi: 'elcap', elcap_mode: 'window', pointsharing: null }))).toEqual({ key: 'casual.scoring_most_explained', threshold: null, flashMultiplier: null, bestN: null })
    expect(scoringSummary(comp({ tyyppi: 'elcap', elcap_mode: 'day', pointsharing: '15' }))).toEqual({ key: 'casual.scoring_best_day_explained', threshold: 15, flashMultiplier: null, bestN: null })
  })

  it('summarises points by grade', () => {
    expect(scoringSummary(comp({ tyyppi: 'grade_points', flash_multiplier: 1.5, best_n: 5 }))).toEqual({
      key: 'casual.scoring_grade_explained', threshold: null, flashMultiplier: 1.5, bestN: 5,
    })
    expect(scoringSummary(comp({ tyyppi: 'grade_points', flash_multiplier: 1.2, best_n: null }))).toEqual({
      key: 'casual.scoring_grade_every_explained', threshold: null, flashMultiplier: 1.2, bestN: null,
    })
    expect(scoringSummary(comp({ tyyppi: 'grade_points' })).flashMultiplier).toBe(1.2)
  })
})

describe('gradeRangeLabel', () => {
  it('labels a grade range', () => {
    expect(gradeRangeLabel(comp({ grade_min: { id: 1, name: '6a' }, grade_max: { id: 2, name: '7a' } }))).toEqual({
      key: 'casual.grade_range_between', params: { min: '6a', max: '7a' },
    })
    expect(gradeRangeLabel(comp({ grade_min: { id: 1, name: '6a' }, grade_max: null }))).toEqual({
      key: 'casual.grade_range_from', params: { min: '6a', max: null },
    })
    expect(gradeRangeLabel(comp({ grade_max: { id: 2, name: '7a' } }))).toEqual({
      key: 'casual.grade_range_up_to', params: { min: null, max: '7a' },
    })
    expect(gradeRangeLabel(comp({ grade_min: null, grade_max: null }))).toBeNull()
    expect(gradeRangeLabel(comp())).toBeNull()
  })
})

describe('usesTries', () => {
  it('is true only for points by grade', () => {
    expect(usesTries(comp({ tyyppi: 'grade_points' }))).toBe(true)
    expect(usesTries(comp({ tyyppi: 'variable_points' }))).toBe(false)
    expect(usesTries(comp({ tyyppi: 'elcap' }))).toBe(false)
  })
})

describe('leaderboardRows', () => {
  it('reads points results: one category, rows keyed by climber, ranked by standing', () => {
    const data = {
      results: [{
        category: { id: 1, nimi: 'Open' },
        results: {
          12: { standing: 2, climber: { id: 12, etunimi: 'Bea', sukunimi: 'B' }, amountTops: 4, points: 700.5 },
          11: { standing: 1, climbername: 'Aino A', contid: 11, amountTops: 6, points: 1300 },
        },
      }],
    }
    expect(leaderboardRows(comp({ tyyppi: 'variable_points' }), data, 12)).toEqual([
      { rank: 1, climberId: 11, name: 'Aino A', routes: 6, points: 1300, day: null, me: false },
      { rank: 2, climberId: 12, name: 'Bea B', routes: 4, points: 700.5, day: null, me: true },
    ])
  })

  it('reads most-climbs results, already ranked', () => {
    const data = { results: [
      { climber_id: 3, climber_name: 'Cid C', problems_climbed: 9, avg_grade: 6.1, completion_date: '2026-12-28' },
      { climber_id: 4, climber_name: 'Dan D', problems_climbed: 7, avg_grade: null, completion_date: '2026-12-29' },
    ] }
    expect(leaderboardRows(comp({ tyyppi: 'elcap', elcap_mode: 'day' }), data, 99)).toEqual([
      { rank: 1, climberId: 3, name: 'Cid C', routes: 9, points: null, day: '2026-12-28', me: false },
      { rank: 2, climberId: 4, name: 'Dan D', routes: 7, points: null, day: '2026-12-29', me: false },
    ])
  })

  it('is empty before anyone has climbed, whatever shape the empty answer takes', () => {
    expect(leaderboardRows(comp({ tyyppi: 'variable_points' }), { results: [] }, 1)).toEqual([])
    expect(leaderboardRows(comp({ tyyppi: 'variable_points' }), { results: [{ category: { id: 1 }, results: [] }] }, 1)).toEqual([])
    expect(leaderboardRows(comp({ tyyppi: 'elcap' }), { results: [] }, 1)).toEqual([])
    expect(leaderboardRows(comp({ tyyppi: 'elcap' }), null, 1)).toEqual([])
  })
})

describe('isCasualComp', () => {
  it('reads the flag however the backend serialised it; "0" is not casual', () => {
    for (const yes of [true, 1, '1']) expect(isCasualComp({ casual: yes })).toBe(true)
    for (const no of [false, 0, '0', null, undefined, '']) expect(isCasualComp({ casual: no })).toBe(false)
    expect(isCasualComp(null)).toBe(false)
  })
})
