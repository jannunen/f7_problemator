import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { pinia } from '../src/js/stores/index.js'

// Same harness as test/compEntryRows.test.js: no DOM, the entry components
// are server-rendered with Framework7 stubbed, and the HTML inspected.
vi.mock('@js/helpers', async () => ({ right: (await import('../src/js/helpers/utils.js')).right, handleValidationErrors: () => '' }))
vi.mock('@js/api.js', () => ({
  webendpoint: '',
  endpoint: '',
  default: {
    getCompResults: vi.fn().mockResolvedValue(null),
    getPointsPerRoute: vi.fn().mockResolvedValue({}),
    getCompRouteStats: vi.fn().mockResolvedValue(null),
    saveCheckpoint: vi.fn(),
    deleteCheckpoint: vi.fn().mockResolvedValue({ ok: true }),
    saveTick: vi.fn(),
    deleteTickByProblem: vi.fn(),
    ranking: vi.fn().mockResolvedValue({}),
  },
}))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: vi.fn(() => ({ open() {} })) } } }))
// The rows' Save buttons' click handlers, in render order, so a test can press
// one (only they bind `disabled`; the page's toggle buttons do not).
const pressed = vi.hoisted(() => ({ saves: [], deletes: [] }))
vi.mock('@components/PButton.vue', async (importOriginal) => {
  const { h: hh } = await import('vue')
  const Real = (await importOriginal()).default
  return {
    default: {
      name: 'PButton',
      inheritAttrs: false,
      setup(_, { attrs, slots }) {
        if ('disabled' in attrs) pressed.saves.push(attrs.onClick)
        return () => hh(Real, attrs, slots)
      },
    },
  }
})

import { queryClient } from '@js/queryClient'
import { f7 } from 'framework7-vue'
const api = (await import('@js/api.js')).default

const CompetitionEntry = (await import('../src/components/comps/CompetitionEntry.vue')).default
const PublicCompetitionEntry = (await import('../src/components/comps/PublicCompetitionEntry.vue')).default
const PointsPerRoute = (await import('../src/components/comps/PointsPerRoute.vue')).default

useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    if (name === 'f7-swipeout-button') pressed.deletes.push(attrs.onClick)
    return () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s()))
  },
})
const F7 = ['f7-popup', 'f7-page', 'f7-navbar', 'f7-nav-right', 'f7-link', 'f7-block', 'f7-block-title',
  'f7-list', 'f7-list-item', 'f7-swipeout-actions', 'f7-swipeout-button', 'f7-stepper',
  'f7-toolbar', 'f7-tabs', 'f7-tab']

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'open' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }
const route = (id, num, stageId) => ({ id, tag: `B0${id}`, colour: { code: '#e11d48', textcolor: '#fff' }, pivot: { num, max_points: 100, stage_id: stageId } })
// Virtual: no colour, no tag, no grade.
const virtualRoute = (id, num, stageId) => ({ id, tag: null, colour: null, pivot: { num, max_points: 100, stage_id: stageId } })
const baseComp = (over = {}) => ({
  id: 9,
  tyyppi: 'variable_points',
  name: 'Staged comp',
  timespan_start: null,
  timespan_end: null,
  userticks: {},
  problems: [route(101, 1, null), route(102, 2, 31), virtualRoute(201, 1, 32), virtualRoute(202, 2, 32)],
  categories: [],
  paidregistrations: [{ id: 5, pivot: { serieid: 7 } }],
  judges: [],
  ...over,
})
const staged = (over = {}) => baseComp({ stages: [Q, F], current_stage_id: 31, my_stage_ids: [31], ...over })
const inFinalNotEntered = (over = {}) => staged({ stages: [{ ...Q, status: 'locked' }, F], current_stage_id: 32, my_stage_ids: [31], ...over })

const render = async (Component, comp, { routeStats = null } = {}) => {
  const queryKeyName = Component === PublicCompetitionEntry ? 'public-competition' : 'competition'
  queryClient.clear()
  pressed.saves.length = 0
  pressed.deletes.length = 0
  queryClient.setQueryData([queryKeyName, comp.id], comp)
  if (routeStats != null) queryClient.setQueryData(['comp-route-stats', comp.id], routeStats)
  const app = createSSRApp({ render: () => h(Component, { comp }) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}
const count = (html, needle) => html.split(needle).length - 1
// The entry rows, by the problem id each one carries.
const rowIds = (html) => [...html.matchAll(/data-stub="f7-list-item"[^>]*data-problem-id="(\d+)"/g)].map((m) => Number(m[1]))
const steppers = (html) => [...html.matchAll(/<div data-stub="f7-stepper"([^>]*)>/g)].map((m) => m[1])
const saveButtons = (html) => [...html.matchAll(/<button class="p-btn[^"]*"([^>]*)>(?:Save|Saving)/g)].map((m) => m[1])
const SWIPEOUT_ON = /(^|\s)swipeout(="true"|\s|$)/
const SPORT_HINT = messages.en.comps.sport_points_hint
const isDisabled = (attrs) => /\sdisabled(\s|=|$)/.test(attrs)

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())

describe('CompetitionEntry: one stage at a time', () => {
  it('test_without_stages_every_route_is_listed_and_no_chips_or_banner', async () => {
    for (const comp of [baseComp(), baseComp({ stages: [Q], current_stage_id: 31, my_stage_ids: [] })]) {
      const html = await render(CompetitionEntry, comp)
      expect(rowIds(html)).toEqual([201, 101, 202, 102])
      expect(html).not.toContain('data-test="stage-chips"')
      expect(html).not.toContain('data-test="stage-block"')
      expect(html).toMatch(/ce-bar__count[^>]*>0<\/span><span[^>]*>\/4<\/span>/)
      steppers(html).forEach((a) => expect(isDisabled(a)).toBe(false))
    }
  })

  it('test_current_open_stage_lists_only_its_routes', async () => {
    const html = await render(CompetitionEntry, staged({ userticks: { 101: { problemid: 101, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([101, 102])
    expect(html).toMatch(/ce-bar__count[^>]*>1<\/span><span[^>]*>\/2<\/span>/)
    expect(html).toMatch(/<dt>Problems<\/dt><dd>2<\/dd>/)
    expect(html).toContain('data-test="stage-chips"')
    expect(html).toContain('>Qualifying</button>')
    expect(html).toContain('>Final</button>')
    expect(html).not.toContain('data-test="stage-block"')
  })

  it('test_final_is_shown_read_only_to_a_climber_who_is_not_in_it', async () => {
    // A tick on a final route stands in for "the climber's existing ticks".
    const html = await render(CompetitionEntry, inFinalNotEntered({ userticks: { 201: { problemid: 201, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([201, 202])
    expect(html).toMatch(/data-test="stage-block"[^>]*>[\s\S]*?You are not in this stage\./)
    expect(html.indexOf('data-test="stage-block"')).toBeLessThan(html.indexOf('data-stub="f7-list-item"'))
    // every entry control is disabled or gone, as when the competition is not ongoing
    expect(steppers(html)).toHaveLength(2)
    steppers(html).forEach((a) => expect(isDisabled(a)).toBe(true))
    expect(saveButtons(html)).toHaveLength(2)
    saveButtons(html).forEach((a) => expect(isDisabled(a)).toBe(true))
    expect(html).not.toContain('data-stub="f7-swipeout-button"')
    expect(html).not.toContain('data-test="delete-ascent"')
    // the tick itself stays visible
    expect(count(html, 'ce-row--ticked')).toBe(1)
    expect(html).toMatch(/ce-bar__count[^>]*>1<\/span><span[^>]*>\/2<\/span>/)
  })

  it('a closed stage is read-only too, and says it is closed', async () => {
    const html = await render(CompetitionEntry, staged({ stages: [{ ...Q, status: 'locked' }, F], current_stage_id: 31, my_stage_ids: [31], userticks: { 101: { problemid: 101, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([101, 102])
    expect(html).toContain('This stage is closed. Its results can no longer be changed.')
    steppers(html).forEach((a) => expect(isDisabled(a)).toBe(true))
    expect(html).not.toContain('data-test="delete-ascent"')
    expect(count(html, 'ce-row--ticked')).toBe(1)
  })

  it('a closed stage disables the sport field and the ladders', async () => {
    const locked = { stages: [{ ...Q, status: 'locked' }, F], current_stage_id: 31, my_stage_ids: [31] }
    const sport = await render(CompetitionEntry, staged({ ...locked, tyyppi: 'sport', problems: [101, 102].map((id, i) => ({ ...route(id, i + 1, 31), pivot: { num: i + 1, stage_id: 31, bind_to_category: 7 } })) }))
    const inputs = [...sport.matchAll(/<input([^>]*placeholder="Enter points"[^>]*)>/g)].map((m) => m[1])
    expect(inputs).toHaveLength(2)
    inputs.forEach((a) => expect(isDisabled(a)).toBe(true))
    const ladders = await render(CompetitionEntry, staged({ ...locked, tyyppi: 'ifsc_2024_bouldering' }))
    expect(count(ladders, 'data-test="ladder"')).toBe(2)
    expect(count(ladders, 'ladder--disabled')).toBe(2)
  })

  it('test_finalist_can_enter_the_final', async () => {
    const html = await render(CompetitionEntry, inFinalNotEntered({ my_stage_ids: [31, 32], userticks: { 101: { problemid: 101, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([201, 202])
    expect(html).not.toContain('data-test="stage-block"')
    steppers(html).forEach((a) => expect(isDisabled(a)).toBe(false))
    saveButtons(html).forEach((a) => expect(isDisabled(a)).toBe(false))
    expect(count(html, 'data-stub="f7-swipeout-button"')).toBe(2)
    // the qualifier's tick does not count in the final
    expect(html).toMatch(/ce-bar__count[^>]*>0<\/span><span[^>]*>\/2<\/span>/)
  })

  it('test_virtual_routes_of_a_stage_render_without_colour_or_tag', async () => {
    const html = await render(CompetitionEntry, inFinalNotEntered({ my_stage_ids: [31, 32], tyyppi: 'fixed_points_best_n' }))
    expect(rowIds(html)).toEqual([201, 202])
    expect(count(html, 'background-color:#888')).toBeGreaterThanOrEqual(2)
    expect(html).not.toContain('undefined')
  })

  it('test_older_backend_with_stages_but_no_my_stage_ids_does_not_block', async () => {
    const comp = inFinalNotEntered()
    delete comp.my_stage_ids
    const html = await render(CompetitionEntry, comp)
    expect(rowIds(html)).toEqual([201, 202])
    expect(html).not.toContain('data-test="stage-block"')
    steppers(html).forEach((a) => expect(isDisabled(a)).toBe(false))
    saveButtons(html).forEach((a) => expect(isDisabled(a)).toBe(false))
  })

  it('points per route lists only the chosen stage', async () => {
    const pts = { 7: { category: { id: 7, nimi: 'Open' }, points: [101, 102, 201, 202].map((id) => ({ id, tag: null, pivot: { num: 1 }, points: 100 })) } }
    const html = await render(CompetitionEntry, staged({ points_per_route: pts }))
    expect([...html.matchAll(/data-test="ppr-problem" data-problem-id="(\d+)"/g)].map((m) => Number(m[1]))).toEqual([101, 102])
    const plain = await render(CompetitionEntry, baseComp({ points_per_route: pts }))
    expect(count(plain, 'data-test="ppr-problem"')).toBe(4)
  })

  it('test_route_stats_use_the_stage_s_participants', async () => {
    // Route details list the routes (not points per route) for this type.
    const comp = inFinalNotEntered({ tyyppi: 'fixed_points_best_n', my_stage_ids: [31, 32], stage_entries: { 32: [{ contender_id: 5, category_id: 8 }] } })
    const routeStats = { total_participants: 80, participants_by_category: { 7: 40, 8: 50 }, problems: { 201: { total_ascents: 3, participants: 6, participants_by_category: { 8: 4 }, ascents_by_category: { 8: 2 } } } }
    const html = await render(CompetitionEntry, comp, { routeStats })
    expect(html).toContain('3/6 climbed')
    expect(html).not.toContain('3/80 climbed')
    expect(html).toContain('50% of everyone')
    expect(html).toContain('50% of your category') // 2 of the final's 4 in category 8
  })
})

describe('locked rows lose their swipe and hint; route details name the stage', () => {
  const swipeouts = (html) => [...html.matchAll(/<div data-stub="f7-list-item"([^>]*)>/g)].map((m) => m[1]).filter((a) => /data-problem-id/.test(a))
  const sportFinal = (over = {}) => inFinalNotEntered({
    tyyppi: 'sport',
    problems: [201, 202].map((id, i) => ({ ...virtualRoute(id, i + 1, 32), pivot: { num: i + 1, stage_id: 32, bind_to_category: 7 } })),
    ...over,
  })

  it.each([['CompetitionEntry', CompetitionEntry], ['PublicCompetitionEntry', PublicCompetitionEntry]])('%s: a stage-locked row has no swipeout, an open one keeps it', async (_, Component) => {
    const locked = swipeouts(await render(Component, inFinalNotEntered()))
    expect(locked).toHaveLength(2)
    // f7-list-item's swipeout is a Boolean prop: the stub shows false as the string
    locked.forEach((a) => expect(a).toMatch(/(^|\s)swipeout="false"/))
    const open = swipeouts(await render(Component, inFinalNotEntered({ my_stage_ids: [31, 32] })))
    expect(open).toHaveLength(2)
    open.forEach((a) => expect(a).toMatch(SWIPEOUT_ON))
    const legacy = swipeouts(await render(Component, baseComp()))
    expect(legacy).toHaveLength(4)
    legacy.forEach((a) => expect(a).toMatch(SWIPEOUT_ON))
  })

  it.each([['CompetitionEntry', CompetitionEntry], ['PublicCompetitionEntry', PublicCompetitionEntry]])('%s: the sport hint is hidden while the stage is locked', async (_, Component) => {
    expect(await render(Component, sportFinal({ my_stage_ids: [31, 32] }))).toContain(SPORT_HINT)
    expect(await render(Component, sportFinal())).not.toContain(SPORT_HINT)
  })

  it('the route details tab shows the stage chips, only with stages', async () => {
    const html = await render(CompetitionEntry, staged({ tyyppi: 'fixed_points_best_n' }))
    const routesTab = html.slice(html.indexOf('id="ce-tab-routes"'))
    expect(routesTab).toContain('data-test="stage-chips"')
    expect(count(html, 'data-test="stage-chips"')).toBe(2)
    const plain = await render(CompetitionEntry, baseComp({ tyyppi: 'fixed_points_best_n' }))
    expect(plain).not.toContain('data-test="stage-chips"')
  })
})

describe('PointsPerRoute', () => {
  const pts = {
    7: { category: { id: 7, nimi: 'Open' }, points: [{ id: 201, tag: null, pivot: { num: 1 }, points: 100 }, { id: 202, tag: null, pivot: { num: 2 }, points: 50 }] },
    8: { category: { id: 8, nimi: 'Youth' }, points: [{ id: 201, tag: null, pivot: { num: 1 }, points: 80 }, { id: 202, tag: null, pivot: { num: 2 }, points: 40 }] },
  }
  const renderPpr = async (props) => {
    const app = createSSRApp({ render: () => h(PointsPerRoute, { lastUpdate: dayjs(), pointsPerRoute: pts, ...props }) })
    app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
    return (await renderToString(app)).replace(/<!--.*?-->/g, '')
  }

  it('test_points_per_route_lists_only_the_given_problems', async () => {
    const only = await renderPpr({ problemIds: [201] })
    expect(count(only, 'data-test="ppr-problem"')).toBe(2)
    expect(count(only, 'data-problem-id="201"')).toBe(2)
    expect(only).not.toContain('data-problem-id="202"')
    const all = await renderPpr({})
    expect(count(all, 'data-test="ppr-problem"')).toBe(4)
  })
})

describe('PublicCompetitionEntry: one stage at a time', () => {
  it('test_without_stages_every_route_is_listed_and_no_chips_or_banner', async () => {
    for (const comp of [baseComp(), baseComp({ stages: [Q], current_stage_id: 31, my_stage_ids: [] })]) {
      const html = await render(PublicCompetitionEntry, comp)
      expect(rowIds(html)).toEqual([201, 101, 202, 102])
      expect(html).not.toContain('data-test="stage-chips"')
      expect(html).not.toContain('data-test="stage-block"')
      expect(html).toMatch(/text-3xl font-bold">0<\/span> \/<span class="text-lg">4<\/span>/)
    }
  })

  it('test_current_open_stage_lists_only_its_routes', async () => {
    const html = await render(PublicCompetitionEntry, staged({ userticks: { 101: { problemid: 101, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([101, 102])
    expect(html).toMatch(/text-3xl font-bold">1<\/span> \/<span class="text-lg">2<\/span>/)
    expect(html).toContain('>Qualifying</button>')
    expect(html).toContain('>Final</button>')
    expect(html).not.toContain('data-test="stage-block"')
  })

  it('test_final_is_shown_read_only_to_a_climber_who_is_not_in_it', async () => {
    const html = await render(PublicCompetitionEntry, inFinalNotEntered({ userticks: { 201: { problemid: 201, tries: 1, tries_bonus: 0 } } }))
    expect(rowIds(html)).toEqual([201, 202])
    expect(html).toMatch(/data-test="stage-block"[^>]*>[\s\S]*?You are not in this stage\./)
    expect(steppers(html)).toHaveLength(2)
    steppers(html).forEach((a) => expect(isDisabled(a)).toBe(true))
    expect(saveButtons(html)).toHaveLength(2)
    saveButtons(html).forEach((a) => expect(isDisabled(a)).toBe(true))
    expect(html).not.toContain('data-stub="f7-swipeout-button"')
    expect(html).not.toContain('data-test="delete-ascent"')
    expect(html).toContain('>✓</span>')
  })
})

describe('a write refused for a stage reason', () => {
  const LOCKED = { status: 422, data: { error: 'stage_locked', message: 'This stage is locked.', stage_id: 31, stage_name: 'Qualifying', problemid: 101 } }
  const refused = (response) => Object.assign(new Error('refused'), { response })
  // mutateAsync settles through the query layer's own scheduling
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  const toasts = () => f7.notification.create.mock.calls.map(([o]) => o.subtitle)
  const invalidated = () => queryClient.invalidateQueries.mock.calls.map(([f]) => f?.queryKey)
  const SIGNED_IN = ['CompetitionEntry', CompetitionEntry, ['competition', 9]]
  const PUBLIC = ['PublicCompetitionEntry', PublicCompetitionEntry, ['public-competition', 9]]

  beforeEach(() => {
    f7.notification.create.mockClear()
    api.saveTick.mockReset()
    api.deleteTickByProblem.mockReset()
    api.saveCheckpoint.mockReset()
    vi.spyOn(queryClient, 'invalidateQueries')
  })
  afterAll(() => vi.restoreAllMocks())

  it.each([SIGNED_IN, PUBLIC])('%s: test_a_refused_tick_tells_the_climber_and_refetches_the_competition', async (_, Component, key) => {
    const html = await render(Component, staged())
    expect(rowIds(html)).toEqual([101, 102])
    expect(pressed.saves).toHaveLength(2)
    api.saveTick.mockRejectedValue(refused(LOCKED))
    pressed.saves[0]()
    await settle()
    expect(api.saveTick).toHaveBeenCalledTimes(1) // never retried by the query layer
    expect(toasts()).toEqual(['Not saved: this stage is closed.'])
    expect(invalidated()).toContainEqual(key)
  })

  it.each([SIGNED_IN, PUBLIC])('%s: test_a_refused_delete_does_the_same', async (_, Component, key) => {
    await render(Component, staged({ userticks: { 101: { problemid: 101, tries: 1, tries_bonus: 0 } } }))
    expect(pressed.deletes.length).toBeGreaterThanOrEqual(1)
    api.deleteTickByProblem.mockRejectedValue(refused({ ...LOCKED, data: { ...LOCKED.data, error: 'not_in_stage' } }))
    pressed.deletes[0]()
    await settle()
    expect(api.deleteTickByProblem).toHaveBeenCalledTimes(1)
    expect(toasts()).toEqual(['Not saved: you are not in this stage.'])
    expect(invalidated()).toContainEqual(key)
  })

  it.each([SIGNED_IN, PUBLIC])('%s: a refused sport score does the same', async (_, Component, key) => {
    const sport = staged({ tyyppi: 'sport', my_checkpoint_scores: { 101: 12 }, problems: [101, 102].map((id, i) => ({ ...route(id, i + 1, 31), pivot: { num: i + 1, stage_id: 31, bind_to_category: 7 } })) })
    await render(Component, sport)
    api.saveCheckpoint.mockRejectedValue(refused(LOCKED))
    pressed.saves[0]()
    await settle()
    expect(api.saveCheckpoint).toHaveBeenCalledTimes(1)
    expect(api.saveCheckpoint.mock.calls[0][0]).toMatchObject({ problemid: 101, score: 12 })
    expect(toasts()).toEqual(['Not saved: this stage is closed.'])
    expect(invalidated()).toContainEqual(key)
  })

  it('test_any_other_tick_failure_keeps_the_generic_message', async () => {
    await render(CompetitionEntry, staged())
    for (const err of [new Error('offline'), refused({ status: 422, data: { error: undefined, message: 'checkpoint is outside the defined checkpoints' } })]) {
      f7.notification.create.mockClear()
      api.saveTick.mockRejectedValueOnce(err)
      pressed.saves[0]()
      await settle()
      expect(toasts()).toEqual(['Not saved.'])
    }
    expect(invalidated()).not.toContainEqual(['competition', 9])
  })

  it('the public page still says nothing for any other tick failure, as before', async () => {
    await render(PublicCompetitionEntry, staged())
    api.saveTick.mockRejectedValueOnce(new Error('offline'))
    pressed.saves[0]()
    await settle()
    expect(toasts()).toEqual([])
    expect(invalidated()).not.toContainEqual(['public-competition', 9])
  })
})
