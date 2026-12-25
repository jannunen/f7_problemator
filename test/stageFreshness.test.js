import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { pinia } from '../src/js/stores/index.js'

// A staged competition's stages, current stage and entries change while a
// page is open: the competition is read again when a chip is tapped, and
// polled (45 s) only while it has stages. Same server-render harness as
// test/compEntryStages.test.js; the chip row is stubbed so a test can tap it.
vi.mock('@js/helpers', async () => ({ right: (await import('../src/js/helpers/utils.js')).right, handleValidationErrors: () => '' }))
vi.mock('@js/api.js', () => ({
  webendpoint: '',
  endpoint: '',
  default: {
    getCompetition: vi.fn(() => new Promise(() => {})),
    getCompResults: vi.fn().mockResolvedValue(null),
    getPointsPerRoute: vi.fn().mockResolvedValue({}),
    getCompRouteStats: vi.fn().mockResolvedValue(null),
    ranking: vi.fn().mockResolvedValue({}),
  },
}))
vi.mock('@helpers/socialAuth.js', () => ({ signInWith: vi.fn(), clearSupabaseSession: vi.fn() }))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: vi.fn(() => ({ open() {} })) } } }))
const taps = vi.hoisted(() => ({ handlers: [] }))
vi.mock('../src/components/comps/StageChips.vue', async () => {
  const { h: hh } = await import('vue')
  return {
    default: {
      name: 'StageChips',
      inheritAttrs: false,
      setup(_, { attrs }) {
        taps.handlers.push(attrs['onUpdate:modelValue'])
        return () => hh('div', { 'data-test': 'stage-chips' })
      },
    },
  }
})

import { queryClient } from '@js/queryClient'
import { refetchWhileStaged } from '../src/js/helpers/compStages.js'

const CompetitionEntry = (await import('../src/components/comps/CompetitionEntry.vue')).default
const PublicCompetitionEntry = (await import('../src/components/comps/PublicCompetitionEntry.vue')).default
const JudgingComponent = (await import('../src/components/judging/JudgingComponent.vue')).default
const SingleCompetitionPage = (await import('../src/pages/SingleCompetitionPage.vue')).default

useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup: (_, { attrs, slots }) => () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s())),
})
const F7 = ['f7-popup', 'f7-page', 'f7-navbar', 'f7-nav-left', 'f7-nav-right', 'f7-nav-title', 'f7-link', 'f7-block', 'f7-block-title',
  'f7-list', 'f7-list-item', 'f7-list-input', 'f7-input', 'f7-swipeout-actions', 'f7-swipeout-button', 'f7-stepper',
  'f7-toolbar', 'f7-tabs', 'f7-tab']

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'locked' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }
const comp = (over = {}) => ({
  id: 9,
  tyyppi: 'fixed_points_best_n',
  name: 'Staged comp',
  compname: 'Staged comp',
  timespan_start: null,
  timespan_end: null,
  userticks: {},
  problems: [{ id: 101, tag: null, colour: null, pivot: { num: 1, max_points: 100, stage_id: 31 } }],
  categories: [],
  paidregistrations: [{ id: 5, etunimi: 'A', sukunimi: 'B', pivot: { serieid: 7 } }],
  unpaidregistrations: [],
  judges: [],
  stages: [Q, F],
  current_stage_id: 32,
  my_stage_ids: [31],
  stage_entries: { 31: [{ contender_id: 5, category_id: 7 }], 32: [] },
  ...over,
})

const render = async (root, seed = []) => {
  queryClient.clear()
  seed.forEach(([key, data]) => queryClient.setQueryData(key, data))
  taps.handlers.length = 0
  const app = createSSRApp({ render: root })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())
let invalidate
beforeEach(() => {
  invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue()
})

describe('stage freshness', () => {
  it('test_tapping_a_stage_chip_reads_the_competition_again', async () => {
    const cases = [
      [CompetitionEntry, ['competition', 9]],
      [PublicCompetitionEntry, ['public-competition', 9]],
    ]
    for (const [Component, key] of cases) {
      await render(() => h(Component, { comp: comp() }), [[key, comp()]])
      expect(taps.handlers.length).toBeGreaterThan(0)
      invalidate.mockClear()
      taps.handlers[0](31)
      expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
    }
  })

  it('test_tapping_a_judging_stage_chip_reads_the_competition_again', async () => {
    await render(() => h(JudgingComponent, { compid: 9 }), [[['competition', 9], comp()]])
    expect(taps.handlers).toHaveLength(1)
    invalidate.mockClear()
    taps.handlers[0](31)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['competition', 9] })
  })

  it('test_the_competition_queries_poll_only_while_the_competition_has_stages', async () => {
    const intervalOf = (key) => {
      const q = queryClient.getQueryCache().find({ queryKey: key })
      const fn = q.observers[0]?.options.refetchInterval
      return typeof fn === 'function' ? fn(q) : fn
    }
    await render(() => h(SingleCompetitionPage, { compid: '9' }), [[['competition', 9], comp()]])
    expect(intervalOf(['competition', 9])).toBe(45000)
    await render(() => h(SingleCompetitionPage, { compid: '9' }), [[['competition', 9], comp({ stages: undefined })]])
    expect(intervalOf(['competition', 9])).toBe(false)

    await render(() => h(JudgingComponent, { compid: 9 }), [[['competition', 9], comp()]])
    expect(intervalOf(['competition', 9])).toBe(45000)
    await render(() => h(JudgingComponent, { compid: 9 }), [[['competition', 9], comp({ stages: [Q] })]])
    expect(intervalOf(['competition', 9])).toBe(false)
  })

  it('test_refetchWhileStaged_reads_the_cached_competition', () => {
    expect(refetchWhileStaged({ state: { data: comp() } })).toBe(45000)
    expect(refetchWhileStaged({ state: { data: comp({ stages: [] }) } })).toBe(false)
    expect(refetchWhileStaged({ state: { data: undefined } })).toBe(false)
    expect(refetchWhileStaged(undefined)).toBe(false)
  })

  it('test_entry_and_judging_stage_banners_are_announced', async () => {
    const entry = await render(() => h(CompetitionEntry, { comp: comp() }), [[['competition', 9], comp()]])
    expect(entry).toMatch(/data-test="stage-block"[^>]*role="status"|role="status"[^>]*data-test="stage-block"/)
    const judging = await render(() => h(JudgingComponent, { compid: 9 }), [[['competition', 9], comp({ current_stage_id: 31, stages: [Q, { ...F, status: 'locked' }] })]])
    expect(judging).toMatch(/data-test="stage-block"[^>]*role="status"/)
    expect(judging).toMatch(/data-test="stage-block"[^>]*text-red-900[^>]*dark:text-red-100/)
  })
})
