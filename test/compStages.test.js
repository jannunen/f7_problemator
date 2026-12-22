import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import {
  compStageList, defaultStageId, problemStageId, problemsOfStage, isInStage, stageBlock,
  judgeStageBlock, blockMessageKey, stageRefusal, refusalMessageKey, refusalMessageParams,
  isForeignStageRefusal, stageEntrants,
  entryCategoryId, routeStatTotals, stagePollInterval, judgingResponseStillApplies,
} from '../src/js/helpers/compStages.js'

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'locked' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }

describe('compStages', () => {
  it('test_compStageList_is_empty_without_two_stages', () => {
    expect(compStageList({})).toEqual([])
    expect(compStageList({ stages: null })).toEqual([])
    expect(compStageList({ stages: [Q] })).toEqual([])
    expect(compStageList(null)).toEqual([])
    expect(compStageList({ stages: [F, Q] })).toEqual([Q, F])
  })

  it('test_defaultStageId_prefers_current_stage_id_then_first_open_then_last', () => {
    expect(defaultStageId({ stages: [Q, F], current_stage_id: 32 })).toBe(32)
    expect(defaultStageId({ stages: [Q, F], current_stage_id: '32' })).toBe(32)
    expect(defaultStageId({ stages: [Q, F] })).toBe(32)
    expect(defaultStageId({ stages: [{ ...Q, status: 'open' }, F] })).toBe(31)
    expect(defaultStageId({ stages: [Q, { ...F, status: 'locked' }] })).toBe(32)
    expect(defaultStageId({})).toBeNull()
  })

  it('test_problemsOfStage_puts_null_stage_id_in_the_first_stage_and_returns_the_same_array_without_stages', () => {
    const list = compStageList({ stages: [Q, F] })
    const a = { id: 1, pivot: { stage_id: null } }
    const b = { id: 2, pivot: { stage_id: 32 } }
    const c = { id: 3, pivot: { stage_id: '31' } }
    const d = { id: 4 }
    const all = [a, b, c, d]
    expect(problemStageId(a, list)).toBe(31)
    expect(problemsOfStage(all, list, 31)).toEqual([a, c, d])
    expect(problemsOfStage(all, list, '32')).toEqual([b])
    expect(problemsOfStage(all, [], 31)).toBe(all)
    expect(problemsOfStage(all, list, null)).toBe(all)
  })

  it('test_isInStage_reads_my_stage_ids_and_is_true_when_they_are_missing', () => {
    const comp = { stages: [Q, F], my_stage_ids: [31] }
    expect(isInStage(comp, 31)).toBe(true)
    expect(isInStage(comp, 32)).toBe(false)
    expect(isInStage(comp, '31')).toBe(true)
    expect(isInStage({ stages: [Q, F] }, 32)).toBe(true)
  })

  it('test_stageBlock_locked_wins_over_not_in_stage_and_is_null_without_stages', () => {
    expect(stageBlock({ stages: [Q, F], my_stage_ids: [] }, 31)).toBe('locked')
    expect(stageBlock({ stages: [Q, F], my_stage_ids: [31] }, 32)).toBe('not_in_stage')
    expect(stageBlock({ stages: [Q, F], my_stage_ids: [31, 32] }, 32)).toBeNull()
    expect(stageBlock({ stages: [Q] }, 31)).toBeNull()
    expect(stageBlock({ stages: [Q, F] }, 99)).toBeNull()
    expect(blockMessageKey('locked')).toBe('stages.stage_closed')
    expect(blockMessageKey('not_in_stage')).toBe('stages.not_in_stage')
    expect(blockMessageKey(null)).toBeNull()
  })

  it('test_judgeStageBlock_ignores_entries', () => {
    const comp = { stages: [Q, F], my_stage_ids: [] }
    expect(judgeStageBlock(comp, 31)).toBe('locked')
    expect(judgeStageBlock(comp, 32)).toBeNull()
    expect(judgeStageBlock({ stages: [Q] }, 31)).toBeNull()
  })

  it('test_stageRefusal_reads_only_422_with_a_stage_code', () => {
    const e = (status, data) => ({ response: { status, data } })
    expect(stageRefusal(e(422, { error: 'stage_locked', stage_id: 31, stage_name: 'Final', problemid: 5 })))
      .toEqual({ reason: 'stage_locked', stageId: 31, stageName: 'Final', problemId: 5 })
    expect(stageRefusal(e(422, { error: 'not_in_stage' })))
      .toEqual({ reason: 'not_in_stage', stageId: null, stageName: null, problemId: null })
    expect(stageRefusal(e(422, { message: 'x' }))).toBeNull()
    expect(stageRefusal(e(400, { error: 'stage_locked' }))).toBeNull()
    expect(stageRefusal(new Error('Network Error'))).toBeNull()
    expect(stageRefusal(null)).toBeNull()
  })

  it('test_refusalMessageKey', () => {
    expect(refusalMessageKey({ reason: 'stage_locked' })).toBe('stages.refused_locked')
    expect(refusalMessageKey({ reason: 'not_in_stage' })).toBe('stages.refused_not_in_stage')
    expect(refusalMessageKey({ reason: 'not_in_stage' }, { judge: true })).toBe('stages.contender_not_in_stage')
  })

  it('test_isForeignStageRefusal_is_true_only_when_the_stage_id_is_none_of_this_screens_own', () => {
    expect(isForeignStageRefusal({ stageId: 31 }, [Q, F])).toBe(false)
    expect(isForeignStageRefusal({ stageId: '31' }, [Q, F])).toBe(false) // string/number
    expect(isForeignStageRefusal({ stageId: 99 }, [Q, F])).toBe(true) // a stage of another competition sharing the route
    expect(isForeignStageRefusal({ stageId: null }, [Q, F])).toBe(false) // nothing to compare: not called foreign
    expect(isForeignStageRefusal({ stageId: 99 }, [])).toBe(true)
    expect(isForeignStageRefusal({ stageId: 99 }, null)).toBe(true)
  })

  it('test_refusalMessageKey_names_the_stage_when_the_refusal_is_foreign_and_the_server_named_it', () => {
    // A route shared with another competition: the write was refused by THAT
    // competition's stage gate, not this screen's own (none of `stages`
    // matches). The generic "this stage is closed" would read as if it were
    // about the stage the climber/judge is currently looking at.
    const foreign = { reason: 'stage_locked', stageId: 99, stageName: 'Final' }
    expect(refusalMessageKey(foreign, { stages: [Q, F] })).toBe('stages.refused_locked_foreign')
    expect(refusalMessageKey({ ...foreign, reason: 'not_in_stage' }, { stages: [Q, F] }))
      .toBe('stages.refused_not_in_stage_foreign')
    expect(refusalMessageKey({ ...foreign, reason: 'not_in_stage' }, { judge: true, stages: [Q, F] }))
      .toBe('stages.contender_not_in_stage_foreign')
    // A refusal from one of this screen's own stages is never "foreign", even with a name.
    expect(refusalMessageKey({ ...foreign, stageId: 31 }, { stages: [Q, F] })).toBe('stages.refused_locked')
    // The server named no stage: nothing to prefix with, so the generic text.
    expect(refusalMessageKey({ reason: 'stage_locked', stageId: 99, stageName: null }, { stages: [Q, F] }))
      .toBe('stages.refused_locked')
    // No stages list given (a caller that never passes one): unaffected, as before.
    expect(refusalMessageKey(foreign)).toBe('stages.refused_locked')
  })

  it('test_refusalMessageParams_carries_the_stage_name_for_interpolation', () => {
    expect(refusalMessageParams({ stageName: 'Final' })).toEqual({ stage: 'Final' })
    expect(refusalMessageParams({ stageName: null })).toEqual({ stage: '' })
    expect(refusalMessageParams(null)).toEqual({ stage: '' })
  })

  it('test_stageEntrants_filters_by_stage_entries_and_returns_everyone_when_unknown', () => {
    const people = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const comp = { stage_entries: { 32: [{ contender_id: 3, category_id: 7 }, { contender_id: 1, category_id: 7 }, { contender_id: 3, category_id: 8 }] } }
    expect(stageEntrants(comp, 32, people)).toEqual([{ id: 1 }, { id: 3 }])
    expect(stageEntrants(comp, 31, people)).toBe(people)
    expect(stageEntrants({}, 32, people)).toBe(people)
  })

  it('test_entryCategoryId_uses_the_stage_entry_then_the_fallback', () => {
    const comp = { stage_entries: { 32: [{ contender_id: 3, category_id: 7 }, { contender_id: 3, category_id: 8 }] } }
    expect(entryCategoryId(comp, 32, 3, 99)).toBe(7)
    expect(entryCategoryId(comp, 32, 4, 99)).toBe(99)
    expect(entryCategoryId(comp, 31, 3, 99)).toBe(99)
    expect(entryCategoryId({}, 32, 3, 99)).toBe(99)
  })

  it('test_entryCategoryId_prefers_the_entry_of_the_fallback_category_when_there_are_several', () => {
    // The first stage holds one entry per (contender, category).
    const comp = { stage_entries: { 31: [{ contender_id: 3, category_id: 7 }, { contender_id: 3, category_id: 8 }, { contender_id: 4, category_id: 7 }] } }
    expect(entryCategoryId(comp, 31, 3, 8)).toBe(8)
    expect(entryCategoryId(comp, 31, 3, '8')).toBe(8)
    expect(entryCategoryId(comp, 31, 3, 7)).toBe(7)
    // No entry of the fallback category: the first entry.
    expect(entryCategoryId(comp, 31, 3, 99)).toBe(7)
    expect(entryCategoryId(comp, 31, 4, 8)).toBe(7)
  })

  it('test_routeStatTotals_prefers_the_per_problem_numbers', () => {
    const route = { total_participants: 10, participants_by_category: { 7: 5 } }
    expect(routeStatTotals(route, { participants: 6, participants_by_category: { 7: 3 } }, 7)).toEqual({ total: 6, category: 3 })
    expect(routeStatTotals(route, { participants_by_category: { 7: 1 } }, 7)).toEqual({ total: 10, category: 5 })
    expect(routeStatTotals(route, {}, null)).toEqual({ total: 10, category: null })
    expect(routeStatTotals({}, {}, 7)).toEqual({ total: 0, category: 0 })
  })

  it('test_routeStatTotals_per_problem_category_never_falls_back_to_the_whole_competition', () => {
    const route = { total_participants: 80, participants_by_category: { 7: 40 } }
    // a final route: its own entrants, none of them in category 7
    expect(routeStatTotals(route, { participants: 6, participants_by_category: { 8: 4 } }, 7)).toEqual({ total: 6, category: 0 })
    expect(routeStatTotals(route, { participants: 6 }, 7)).toEqual({ total: 6, category: 0 })
    // legacy (no per-problem participants): the competition-wide count, as today
    expect(routeStatTotals(route, { total_ascents: 3 }, 7)).toEqual({ total: 80, category: 40 })
  })

  it('test_stagePollInterval_polls_only_a_competition_with_stages', () => {
    expect(stagePollInterval(null)).toBe(false)
    expect(stagePollInterval(undefined)).toBe(false)
    expect(stagePollInterval({})).toBe(false)
    expect(stagePollInterval({ stages: [] })).toBe(false)
    expect(stagePollInterval({ stages: [Q] })).toBe(false)
    expect(stagePollInterval({ stages: [Q, F] })).toBe(45000)
  })

  it('test_judgingResponseStillApplies_is_false_once_the_stage_or_contender_changed_mid_flight', () => {
    const requested = { stageId: 31, contid: 501 }
    expect(judgingResponseStillApplies(requested, { stageId: 31, contid: 501 })).toBe(true)
    // The judge tapped a different stage chip while the write was in flight.
    expect(judgingResponseStillApplies(requested, { stageId: 32, contid: 501 })).toBe(false)
    // The judge picked a different contender while the write was in flight.
    expect(judgingResponseStillApplies(requested, { stageId: 31, contid: 502 })).toBe(false)
    // Not staged: both sides carry no stage id, which is not a mismatch.
    expect(judgingResponseStillApplies({ stageId: null, contid: 501 }, { stageId: null, contid: 501 })).toBe(true)
    expect(judgingResponseStillApplies({ stageId: undefined, contid: 501 }, { stageId: undefined, contid: 501 })).toBe(true)
    // No contender was chosen yet, on either side.
    expect(judgingResponseStillApplies({ stageId: 31, contid: null }, { stageId: 31, contid: null })).toBe(true)
  })

  it('test_every_stages_key_exists_in_en_and_fi', () => {
    const en = JSON.parse(readFileSync('src/js/i18n/locales/en.json', 'utf8')).stages
    const fi = JSON.parse(readFileSync('src/js/i18n/locales/fi.json', 'utf8')).stages
    const expected = {
      stage: 'Stage', overall: 'Overall', closed: 'closed',
      stage_closed: 'This stage is closed. Its results can no longer be changed.',
      not_in_stage: 'You are not in this stage.',
      contender_not_in_stage: 'This contender is not in this stage.',
      refused_locked: 'Not saved: this stage is closed.',
      refused_not_in_stage: 'Not saved: you are not in this stage.',
      refused_locked_foreign: 'Not saved: {stage} is closed.',
      refused_not_in_stage_foreign: 'Not saved: you are not in {stage}.',
      contender_not_in_stage_foreign: 'This contender is not in {stage}.',
      no_results: 'No results yet.', position: 'Pos',
      load_failed: 'Could not load the results of this stage.',
    }
    for (const k of Object.keys(expected)) {
      expect(typeof fi[k]).toBe('string')
      expect(fi[k].length).toBeGreaterThan(0)
    }
    expect(en).toEqual(expected)
    expect(Object.keys(fi).sort()).toEqual(Object.keys(expected).sort())
  })
})
