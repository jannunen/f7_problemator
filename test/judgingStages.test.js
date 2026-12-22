import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'

// Same harness as test/compEntryStages.test.js: no DOM, the judging components
// are server-rendered with Framework7 stubbed, and the HTML inspected.
vi.mock('axios', () => ({
  default: {
    get: vi.fn(async () => ({ data: {} })),
    post: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}))
vi.mock('@js/api.js', () => ({
  webendpoint: '',
  endpoint: '',
  default: {
    getCompetition: vi.fn().mockResolvedValue(null),
    addCompAscent: vi.fn(),
    fetchCompAscents: vi.fn(),
    removeCompAscent: vi.fn(),
    removeJudgeAscent: vi.fn(),
    findContenderInComp: vi.fn(),
    addTopAscent: vi.fn(),
    addCheckpointAscent: vi.fn(),
  },
}))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: vi.fn(() => ({ open() {} })) } } }))

import axios from 'axios'
import { queryClient } from '@js/queryClient'
import { judgeAddPayload, judgeSubmit, ascentsOfStage, sportRoutesFor, stageSwitchReset, refusalMessageKey } from '../src/js/helpers/compStages.js'

const JudgingComponent = (await import('../src/components/judging/JudgingComponent.vue')).default
const BoulderJudging = (await import('../src/components/judging/BoulderJudging.vue')).default
const SportJudging = (await import('../src/components/judging/SportJudging.vue')).default

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s()))
  },
})
const F7 = ['f7-block', 'f7-list', 'f7-list-input', 'f7-list-item', 'f7-input']

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'open' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }
const route = (id, num, stageId) => ({ id, tag: `B0${id}`, colour: { name: 'Red' }, pivot: { num, max_points: 100, stage_id: stageId } })
// Virtual: no colour, no tag, no grade.
const virtualRoute = (id, num, stageId) => ({ id, tag: null, colour: null, pivot: { num, max_points: 100, stage_id: stageId } })
const person = (id, first, last) => ({ id, etunimi: first, sukunimi: last, name: `${first} ${last}`, serieid: 7 })
const baseComp = (over = {}) => ({
  id: 7,
  tyyppi: 'checkpoint_points',
  compname: 'Staged comp',
  problems: [route(101, 1, null), route(102, 2, 31), virtualRoute(201, 1, 32), virtualRoute(202, 2, 32)],
  paidregistrations: [person(501, 'Ada', 'A'), person(502, 'Bo', 'B'), person(503, 'Cy', 'C')],
  ...over,
})
const staged = (over = {}) => baseComp({
  stages: [Q, F],
  current_stage_id: 32,
  stage_entries: {
    31: [{ contender_id: 501, category_id: 7 }, { contender_id: 502, category_id: 7 }, { contender_id: 503, category_id: 7 }],
    32: [{ contender_id: 501, category_id: 7 }],
  },
  ...over,
})

const mount = async (root) => {
  const app = createSSRApp({ render: root })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}
const renderJudging = async (comp) => {
  queryClient.clear()
  queryClient.setQueryData(['competition', comp.id], comp)
  return mount(() => h(JudgingComponent, { compid: comp.id }))
}
// The checkpoint problem select's options (BoulderJudging) and the sport route
// select's options (SportJudging), by the problem id each one carries.
const optionIds = (html) => [...html.matchAll(/<option value="(\d+)"/g)].map((m) => Number(m[1]))
const isDisabled = (attrs) => /\sdisabled(\s|=|$)/.test(attrs)
const buttonAttrs = (html, label) => [...html.matchAll(new RegExp(`<button([^>]*)>\\s*${label}\\s*</button>`, 'g'))].map((m) => m[1])
const BANNER = messages.en.stages.stage_closed

beforeEach(() => {
  axios.delete.mockClear()
})

describe('judging: one stage at a time', () => {
  it('test_removeJudgeAscent_calls_the_two_parameter_route', async () => {
    const real = (await vi.importActual('@js/api.js')).default
    await real.removeJudgeAscent({ compid: 7, tickid: 55 })
    expect(axios.delete).toHaveBeenCalledTimes(1)
    expect(axios.delete.mock.calls[0][0]).toMatch(/\/competitions\/7\/ascents\/55$/)
  })

  it('test_removeJudgeAscent_mutation_wraps_the_api_call_without_cache_work', async () => {
    const { mutations } = await import('@js/mutations.js')
    const api = (await import('@js/api.js')).default
    api.removeJudgeAscent.mockResolvedValue({ error: false })
    await expect(mutations.removeJudgeAscent().mutationFn({ compid: 7, tickid: 55 })).resolves.toEqual({ error: false })
    expect(api.removeJudgeAscent).toHaveBeenCalledWith({ compid: 7, tickid: 55 })
    expect(mutations.removeJudgeAscent().onSuccess).toBeUndefined()
  })

  it('test_judging_component_without_stages_renders_no_chips_and_passes_empty_stage_props', async () => {
    for (const comp of [baseComp(), baseComp({ stages: [Q], current_stage_id: 31 })]) {
      const html = await renderJudging(comp)
      expect(html).toContain('Judging sheet - bouldering')
      expect(html).not.toContain('data-test="stage-chips"')
      expect(html).not.toContain('data-test="stage-block"')
      // Every route listed, as today.
      expect(optionIds(html).sort()).toEqual([101, 102, 201, 202])
    }
  })

  it('test_judging_component_with_stages_renders_chips_and_passes_the_current_stage', async () => {
    const html = await renderJudging(staged())
    expect(html).toContain('data-test="stage-chips"')
    expect(html).toMatch(/aria-pressed="true"[^>]*>Final</)
    expect(html).toMatch(/aria-pressed="false"[^>]*>Qualifying</)
    expect(optionIds(html)).toEqual([201, 202])
    expect(html).not.toContain('data-test="stage-block"')

    const closed = await renderJudging(staged({ stages: [Q, { ...F, status: 'locked' }] }))
    expect(closed).toContain('data-test="stage-block"')
    expect(closed).toContain(BANNER)
  })

  it('test_boulder_judging_lists_only_the_chosen_stage_s_routes', async () => {
    const comp = staged()
    const final = await mount(() => h(BoulderJudging, { comp, stages: [Q, F], stageId: 32 }))
    expect(optionIds(final)).toEqual([201, 202])
    const qual = await mount(() => h(BoulderJudging, { comp, stages: [Q, F], stageId: 31 }))
    // null stage_id = the first stage
    expect(optionIds(qual)).toEqual([101, 102])
    const legacy = await mount(() => h(BoulderJudging, { comp: baseComp() }))
    expect(optionIds(legacy).sort()).toEqual([101, 102, 201, 202])
  })

  it('test_sport_judging_lists_only_the_chosen_stage_s_routes', async () => {
    const comp = staged({ tyyppi: 'sport' })
    const final = await mount(() => h(SportJudging, { comp, stages: [Q, F], stageId: 32 }))
    expect(final).toContain('Judging sheet - sport climbing')
    expect(optionIds(final)).toEqual([201, 202])
    const qual = await mount(() => h(SportJudging, { comp, stages: [Q, F], stageId: 31 }))
    expect(optionIds(qual)).toEqual([101, 102])
    const legacy = await mount(() => h(SportJudging, { comp: baseComp({ tyyppi: 'sport' }) }))
    expect(optionIds(legacy).sort()).toEqual([101, 102, 201, 202])
  })

  it('test_closed_stage_shows_the_banner_and_disables_scoring', async () => {
    const comp = staged({ tyyppi: 'fixed_points_best_n', stages: [Q, { ...F, status: 'locked' }] })
    const boulder = await mount(() => h(BoulderJudging, { comp, stages: comp.stages, stageId: 32, stageClosed: true }))
    expect(boulder).toContain('data-test="stage-block"')
    expect(boulder).toContain(BANNER)
    expect(buttonAttrs(boulder, 'Add ascent').map(isDisabled)).toEqual([true])

    const cp = staged({ stages: [Q, { ...F, status: 'locked' }] })
    const checkpoint = await mount(() => h(BoulderJudging, { comp: cp, stages: cp.stages, stageId: 32, stageClosed: true }))
    expect(checkpoint).toContain(BANNER)
    // The checkpoint problem select: no checkpoint can be picked.
    expect(checkpoint).toMatch(/<select[^>]*\sdisabled[^>]*>\s*<option value=""/)

    const sportComp = staged({ tyyppi: 'sport', stages: [Q, { ...F, status: 'locked' }] })
    const sport = await mount(() => h(SportJudging, { comp: sportComp, stages: sportComp.stages, stageId: 32, stageClosed: true }))
    expect(sport).toContain('data-test="stage-block"')
    expect(sport).toContain(BANNER)
    expect(buttonAttrs(sport, 'Add ascent').map(isDisabled)).toEqual([true])

    // An open stage, and no stages at all: nothing disabled, no banner.
    for (const html of [
      await mount(() => h(BoulderJudging, { comp: staged({ tyyppi: 'fixed_points_best_n' }), stages: [Q, F], stageId: 32 })),
      await mount(() => h(BoulderJudging, { comp: baseComp({ tyyppi: 'fixed_points_best_n' }) })),
      await mount(() => h(SportJudging, { comp: baseComp({ tyyppi: 'sport' }) })),
    ]) {
      expect(html).not.toContain(BANNER)
      expect(buttonAttrs(html, 'Add ascent').map(isDisabled)).toEqual([false])
    }
  })

  it('test_judgeAddPayload_is_null_without_stages', () => {
    const args = { comp: baseComp(), contender: 501, numbersText: '1, 2', triesTop: 2, triesBonus: 1 }
    expect(judgeAddPayload({ ...args, stages: [], stageId: null })).toBeNull()
    expect(judgeAddPayload({ ...args, stages: undefined, stageId: 32 })).toBeNull()
  })

  it('test_judgeAddPayload_resolves_numbers_inside_the_chosen_stage', () => {
    const comp = staged()
    const args = { comp, stages: [Q, F], contender: 501, numbersText: '1, 2', triesTop: 2, triesBonus: 1 }
    expect(judgeAddPayload({ ...args, stageId: 32 })).toEqual({
      payload: { comp_id: 7, contender: 501, routeid: [201, 202], tries_top: 2, tries_bonus: 1 },
      unknown: [],
    })
    expect(judgeAddPayload({ ...args, stageId: 31 })).toEqual({
      payload: { comp_id: 7, contender: 501, routeid: [101, 102], tries_top: 2, tries_bonus: 1 },
      unknown: [],
    })
    // Whitespace alone separates too, and the input order is kept.
    expect(judgeAddPayload({ ...args, stageId: 32, numbersText: ' 2  1 ' }).payload.routeid).toEqual([202, 201])
  })

  it('test_judgeAddPayload_reports_unknown_numbers_and_duplicates_once', () => {
    const comp = staged()
    const ret = judgeAddPayload({ comp, stages: [Q, F], stageId: 32, contender: 501, numbersText: '1,9,1,,9', triesTop: 1, triesBonus: 1 })
    expect(ret.payload.routeid).toEqual([201])
    expect(ret.unknown).toEqual(['9'])
  })

  it('test_judgeAddPayload_expands_a_hyphenated_range', () => {
    const comp = staged({
      problems: [virtualRoute(301, 3, 32), virtualRoute(304, 4, 32), virtualRoute(305, 5, 32), virtualRoute(306, 6, 32), virtualRoute(308, 8, 32)],
    })
    const args = { comp, stages: [Q, F], stageId: 32, contender: 501, triesTop: 1, triesBonus: 1 }
    // 3-8 expands to 3,4,5,6,7,8; 7 has no route in this stage and is reported once.
    const ret = judgeAddPayload({ ...args, numbersText: '3-8' })
    expect(ret.payload.routeid).toEqual([301, 304, 305, 306, 308])
    expect(ret.unknown).toEqual(['7'])
  })

  it('test_judgeAddPayload_range_can_be_reversed_and_mixed_with_plain_numbers', () => {
    const comp = staged({ problems: [virtualRoute(301, 3, 32), virtualRoute(304, 4, 32), virtualRoute(305, 5, 32)] })
    const args = { comp, stages: [Q, F], stageId: 32, contender: 501, triesTop: 1, triesBonus: 1 }
    expect(judgeAddPayload({ ...args, numbersText: '5-3' }).payload.routeid).toEqual([301, 304, 305])
    // A plain number and an overlapping range: no duplicate route id.
    expect(judgeAddPayload({ ...args, numbersText: '3, 4-5' }).payload.routeid).toEqual([301, 304, 305])
  })

  it('test_judgeAddPayload_rejects_an_unreasonably_wide_range', () => {
    const comp = staged()
    const ret = judgeAddPayload({ comp, stages: [Q, F], stageId: 32, contender: 501, numbersText: '1-999999', triesTop: 1, triesBonus: 1 })
    expect(ret.payload.routeid).toEqual([])
    expect(ret.unknown).toEqual(['1-999999'])
  })

  it('test_ascentsOfStage_keeps_the_chosen_stage_s_rows_and_null_is_the_first_stage', () => {
    // Rows as competitionAscents answers them: t.*, tickid, pic.* (num, stage_id), tag.
    const rows = [
      { tickid: 1, num: 1, tries: 1, tries_bonus: 1, stage_id: null },
      { tickid: 2, num: 2, tries: 2, tries_bonus: 1, stage_id: 31 },
      { tickid: 3, num: 1, tries: 3, tries_bonus: 2, stage_id: 32 },
      { tickid: 4, num: 2, tries: 1, tries_bonus: 1 },
    ]
    expect(ascentsOfStage(rows, [Q, F], 32).map((r) => r.tickid)).toEqual([3])
    expect(ascentsOfStage(rows, [Q, F], '31').map((r) => r.tickid)).toEqual([1, 2, 4])
    expect(ascentsOfStage(rows, [], null)).toBe(rows)
    expect(ascentsOfStage(undefined, [Q, F], 32)).toEqual([])
  })

  it('test_judgeSubmit_routes_the_add_legacy_toast_or_post', () => {
    const args = { contender: 501, triesTop: 2, triesBonus: 1 }
    // No stages: today's legacy host path, no payload.
    expect(judgeSubmit({ ...args, comp: baseComp(), stages: [], stageId: null, numbersText: '1' })).toEqual({ action: 'legacy' })
    // An unknown number: a toast naming it, nothing sent.
    expect(judgeSubmit({ ...args, comp: staged(), stages: [Q, F], stageId: 32, numbersText: '1, 9, 8, 9' }))
      .toEqual({ action: 'toast_unknown', unknown: ['9', '8'] })
    // Separators only: nothing to send.
    expect(judgeSubmit({ ...args, comp: staged(), stages: [Q, F], stageId: 32, numbersText: ' , ' })).toEqual({ action: 'empty' })
    expect(judgeSubmit({ ...args, comp: staged(), stages: [Q, F], stageId: 32, numbersText: '2' })).toEqual({
      action: 'post',
      payload: { comp_id: 7, contender: 501, routeid: [202], tries_top: 2, tries_bonus: 1 },
    })
  })

  it('test_sportRoutesFor_keeps_unbound_routes_and_the_contender_s_stage_category', () => {
    const bound = (id, num, stageId, bind) => ({ id, pivot: { num, stage_id: stageId, bind_to_category: bind } })
    const comp = staged({
      problems: [bound(101, 1, null, 7), bound(102, 2, 31, 8), bound(201, 1, 32, null), bound(202, 2, 32, 0), bound(203, 3, 32, 7), bound(204, 4, 32, '8'), { id: 205, pivot: null }],
      stage_entries: {
        31: [{ contender_id: 501, category_id: 7 }, { contender_id: 501, category_id: 8 }],
        32: [{ contender_id: 501, category_id: 7 }, { contender_id: 502, category_id: 8 }],
      },
    })
    const ids = (list) => list.map((p) => p.id)
    // No contender: every route of the stage.
    expect(ids(sportRoutesFor(comp, [Q, F], 32, null))).toEqual([201, 202, 203, 204])
    // null and 0 bind = every category; 7 matches; 8 is another category.
    expect(ids(sportRoutesFor(comp, [Q, F], 32, { id: 501, serieid: 8 }))).toEqual([201, 202, 203])
    expect(ids(sportRoutesFor(comp, [Q, F], 32, { id: 502, serieid: 7 }))).toEqual([201, 202, 204])
    // A contender in two categories of the first stage: the entry of their own serieid.
    // (205 has no pivot: the first stage's, and kept as today.)
    expect(ids(sportRoutesFor(comp, [Q, F], 31, { id: 501, serieid: 8 }))).toEqual([102, 205])
    expect(ids(sportRoutesFor(comp, [Q, F], 31, { id: 501, serieid: 7 }))).toEqual([101, 205])
  })

  it('test_stageSwitchReset_clears_routes_and_a_contender_not_in_the_new_stage', () => {
    const comp = staged()
    // contid alone (the typed name nulled `selected`): still tested.
    expect(stageSwitchReset(comp, 32, { contid: 502, selected: null })).toEqual({ clearRoutes: true, clearContender: true })
    expect(stageSwitchReset(comp, 32, { contid: '501', selected: null })).toEqual({ clearRoutes: true, clearContender: false })
    expect(stageSwitchReset(comp, 32, { contid: null, selected: { id: 503 } })).toEqual({ clearRoutes: true, clearContender: true })
    expect(stageSwitchReset(comp, 31, { contid: 502, selected: { id: 502 } })).toEqual({ clearRoutes: true, clearContender: false })
    // Nobody chosen: nothing to clear.
    expect(stageSwitchReset(comp, 32, { contid: null, selected: null })).toEqual({ clearRoutes: true, clearContender: false })
    // Entrants unknown (no stage_entries): the contender stays, the server judges.
    expect(stageSwitchReset(baseComp({ stages: [Q, F] }), 32, { contid: 502, selected: null })).toEqual({ clearRoutes: true, clearContender: false })
  })

  it('test_refusal_copy_for_a_judge', () => {
    const i18n = createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false })
    const t = i18n.global.t
    expect(t(refusalMessageKey({ reason: 'not_in_stage' }, { judge: true }))).toBe('This contender is not in this stage.')
    expect(t(refusalMessageKey({ reason: 'stage_locked' }, { judge: true }))).toBe('Not saved: this stage is closed.')
  })
})
