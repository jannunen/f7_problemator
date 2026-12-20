import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { pinia } from '../src/js/stores/index.js'

// Same server-render harness as compEntryRows.test.js (see the notes there):
// no DOM, Framework7's components stubbed, the HTML inspected.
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
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: () => ({ open() {} }) } } }))

import { queryClient } from '@js/queryClient'

const CompetitionEntry = (await import('../src/components/comps/CompetitionEntry.vue')).default
useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s()))
  },
})
const F7 = ['f7-popup', 'f7-page', 'f7-navbar', 'f7-nav-right', 'f7-link', 'f7-block', 'f7-block-title',
  'f7-list', 'f7-list-item', 'f7-swipeout-actions', 'f7-swipeout-button', 'f7-stepper', 'f7-toolbar', 'f7-tabs', 'f7-tab']

const route = (id, num, extra = {}) => ({ id, tag: `B00${num}`, colour: { code: '#e11d48', textcolor: '#fff' }, pivot: { num, max_points: 100 }, ...extra })
const makeComp = (problems) => ({
  id: 9, tyyppi: 'fixed_points_best_n', name: 'Test comp', timespan_start: null, timespan_end: null,
  userticks: { 1: { problemid: 1, tries: 1, tries_bonus: 0 } }, problems, categories: [], paidregistrations: [], judges: [], nbest: 3,
})
const render = async (comp, locale = 'en') => {
  queryClient.clear()
  queryClient.setQueryData(['competition', comp.id], comp)
  const app = createSSRApp({ render: () => h(CompetitionEntry, { comp }) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale, fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())

describe('CompetitionEntry map tab', () => {
  it('has no map tab and no tab link when none of the routes is on the map', async () => {
    const html = await render(makeComp([route(1, '1'), route(2, '2')]))
    expect(html).not.toContain('comp-map-tab')
    expect(html).not.toContain('ce-tab-map')
    expect(html).not.toContain('data-test="comp-map"')
  })

  it('shows a Map tab with the map once any route is placed', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4' }), route(2, '2')]))
    expect(html).toContain('data-test="comp-map-tab"')
    expect(html).toContain('>Map</div>')
    expect(html).toContain('id="ce-tab-map"')
    expect(html).toContain('data-test="comp-map"')
  })

  it('draws each placed route with its comp number, and the climber\'s ticked one with a green ring', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4' }), route(2, '7', { map_x: '0.5', map_y: '0.4' })]))
    expect(html).toContain('data-route-id="1"')
    expect(html).toContain('data-route-id="2"')
    expect(html).toContain('>7</text>')
    expect(html).toMatch(/data-route-id="1" data-ticked="true"/)
    expect(html).toMatch(/data-route-id="2" data-ticked="false"/)
  })

  it('tells the climber to tap a route, and lists the routes that are not on the map', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4' }), route(2, '2'), route(3, '5')]))
    expect(html).toContain('Tap a route on the map to enter your result.')
    expect(html).toContain('Not on the map: 2, 5')
    expect(html).not.toContain('data-test="comp-map-route"') // nothing selected yet
  })

  it('says all of it in Finnish too', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4' }), route(2, '2')]), 'fi')
    expect(html).toContain('>Kartta</div>')
    expect(html).toContain('Napauta reittiä kartalla')
    expect(html).toContain('Ei kartalla: 2')
  })

  it('still lists every route in the point-entry list, whether or not it is on the map', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4' }), route(2, '2')]))
    expect(html.split('data-stub="f7-list-item"').length - 1).toBe(2)
  })

  it('does not fall over on a route promoted with no colour', async () => {
    const html = await render(makeComp([route(1, '1', { map_x: '0.3', map_y: '0.4', colour: null }), route(2, '2', { colour: null })]))
    expect(html).toContain('data-route-id="1"')
    expect(html).toContain('fill="#888888"') // grey marker, not a crash
  })
})
