import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { useGymStore } from '../src/js/stores/gym.store.js'
import { pinia } from '../src/js/stores/index.js'

dayjs.extend(utc)

// Server-rendered with Framework7 stubbed, as in singleCompetitionPageView.test.js.
vi.mock('@js/helpers', async () => ({ right: (await import('../src/js/helpers/utils.js')).right, handleValidationErrors: () => '' }))
vi.mock('@js/api.js', () => ({
  webendpoint: '',
  endpoint: '',
  default: {
    getCompetition: vi.fn(() => new Promise(() => {})),
    getCompResults: vi.fn(() => new Promise(() => {})),
    getMyCasualComps: vi.fn(() => new Promise(() => {})),
    getCasualInvitable: vi.fn(() => new Promise(() => {})),
  },
}))
vi.mock('@helpers/socialAuth.js', () => ({ signInWith: vi.fn(), clearSupabaseSession: vi.fn() }))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: () => ({ open() {} }) } } }))

import { queryClient } from '@js/queryClient'
const SingleCompetitionPage = (await import('../src/pages/SingleCompetitionPage.vue')).default
const MyCasualComps = (await import('../src/components/comps/MyCasualComps.vue')).default
const CreateCasualCompPage = (await import('../src/pages/CreateCasualCompPage.vue')).default

useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup: (_, { attrs, slots }) => () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s())),
})
const F7 = ['f7-page', 'f7-navbar', 'f7-nav-left', 'f7-nav-right', 'f7-nav-title', 'f7-link', 'f7-block', 'f7-list', 'f7-list-item']

const mount = async (component, props, seed) => {
  queryClient.clear()
  seed()
  const app = createSSRApp({ render: () => h(component, props) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}

const soon = dayjs.utc().subtract(1, 'day').format('YYYY-MM-DD HH:mm:ss')
const later = dayjs.utc().add(6, 'day').format('YYYY-MM-DD HH:mm:ss')

const casual = (over = {}) => ({
  id: 9,
  casual: 1,
  name: 'Friday crew',
  tyyppi: 'variable_points',
  elcap_mode: 'window',
  pointsharing: null,
  join_mode: 'open',
  timespan_start: soon,
  timespan_end: later,
  gyms: [{ id: 3, name: 'Kallio' }],
  creator_name: 'Olli O',
  is_creator: false,
  invited: false,
  restricted: false,
  participates: false,
  share_url: 'https://app.example.test/competitions/9',
  share_qr: 'data:image/png;base64,AAAA',
  judges: [],
  paidregistrations: [],
  unpaidregistrations: [],
  categories: [],
  problems: [],
  ...over,
})
const page = (comp) => mount(SingleCompetitionPage, { compid: 9 }, () => queryClient.setQueryData(['competition', 9], comp))

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout'] }))
afterAll(() => vi.useRealTimers())

describe('a casual competition page', () => {
  it('an organiser competition whose flag arrives as "0" keeps the organiser view', async () => {
    const html = await page(casual({ casual: '0', categories: [], paidregistrations: [] }))
    expect(html).not.toContain('data-test="casual-comp"')
    expect(html).toContain('Categories')
  })

  it('shows a stranger only that it is invite-only, and survives the slim payload', async () => {
    const html = await page({ id: 9, casual: true, restricted: true, join_mode: 'invite', name: 'Secret session', creator_name: 'Olli O', timespan_start: soon, timespan_end: later })
    expect(html).toContain('Secret session')
    expect(html).toContain('This competition is invite-only. Ask Olli O to invite you.')
    expect(html).not.toContain('data-test="casual-join"')
    expect(html).not.toContain('data-test="casual-leaderboard"')
    expect(html).not.toContain('data-test="casual-share"')
    // Not the organiser views: no categories to register in, no score sheet.
    expect(html).not.toContain('Categories')
  })

  it('offers Join on an open competition, with the link to pass on', async () => {
    const html = await page(casual())
    expect(html).toContain('data-test="casual-join"')
    expect(html).toContain('Made by Olli O')
    expect(html).toContain('Kallio')
    expect(html).toContain('value="https://app.example.test/competitions/9"')
    expect(html).toContain('Anyone with the link can join.')
    expect(html).not.toContain('data-test="casual-invite-more"')
    expect(html).toContain('data-test="casual-leaderboard"')
  })

  it('an invited climber can join an invite-only one', async () => {
    const html = await page(casual({ join_mode: 'invite', invited: true }))
    expect(html).toContain('data-test="casual-join"')
    expect(html).toContain('Only invited people can join, even with the link.')
  })

  it('a member sees that they are in instead of a Join button', async () => {
    const html = await page(casual({ participates: { id: 1 } }))
    expect(html).toContain('data-test="casual-joined"')
    expect(html).not.toContain('data-test="casual-join"')
  })

  it('the creator can invite more people', async () => {
    const html = await page(casual({ is_creator: true, participates: { id: 1 }, invitee_ids: [4] }))
    expect(html).toContain('Made by you')
    expect(html).toContain('data-test="casual-invite-more"')
  })

  it('explains most-climbs scoring and its minimum', async () => {
    const html = await page(casual({ tyyppi: 'elcap', elcap_mode: 'day', pointsharing: '12' }))
    expect(html).toContain('Whoever climbs the most different routes in a single day wins.')
    expect(html).toContain('You need at least 12 routes to be ranked.')
  })

  it('explains points by grade with its settings', async () => {
    const html = await page(casual({
      tyyppi: 'grade_points', flash_multiplier: 1.5, best_n: 5,
      grade_min: { id: 1, name: '6a' }, grade_max: { id: 2, name: '7a' },
    }))
    expect(html).toContain('A flash is worth ×1.5.')
    expect(html).toContain('Only your best 5 routes count.')
    expect(html).toContain('Routes 6a – 7a')
    expect(html).toContain('Tries count')
  })

  it('says every route counts when best N is not set', async () => {
    const html = await page(casual({ tyyppi: 'grade_points', flash_multiplier: 1.2, best_n: null }))
    expect(html).toContain('A flash is worth ×1.2. Every route counts.')
  })

  it('shows the range for other formats too', async () => {
    const html = await page(casual({ tyyppi: 'variable_points', grade_min: { id: 1, name: '6a' }, grade_max: null }))
    expect(html).toContain('Routes 6a and harder')
    expect(html).not.toContain('Tries count')
  })

  it('ranks points-by-grade results with counted routes', async () => {
    const comp = casual({ tyyppi: 'grade_points', flash_multiplier: 1.2, best_n: 10, participates: true })
    const html = await mount(SingleCompetitionPage, { compid: 9 }, () => {
      queryClient.setQueryData(['competition', 9], comp)
      queryClient.setQueryData(['comp-results', 9], {
        results: { 5: { results: { 7: { standing: 1, climber: { id: 7, etunimi: 'Ada', sukunimi: 'L' }, amountTops: 3, points: 1900 } } } },
      })
    })
    expect(html).toContain('Ada L')
    expect(html).toContain('1900')
    expect(html).toMatch(/<th[^>]*>Counted<\/th>/)
  })
})

describe('the friends\' competitions list', () => {
  const now = dayjs.utc()
  const item = (over) => ({ gyms: [], participant_count: 2, join_mode: 'open', is_creator: false, joined: true, invited: false, ...over })
  const list = (data) => mount(MyCasualComps, { now }, () => queryClient.setQueryData(['casual-comps'], data))

  it('lists running before upcoming before ended, and offers Create', async () => {
    const html = await list({
      can_create: true,
      next_create_at: null,
      comps: [
        item({ id: 1, name: 'Old one', timespan_start: '2026-01-01 00:00:00', timespan_end: '2026-01-02 00:00:00' }),
        item({ id: 2, name: 'Next one', timespan_start: now.add(3, 'day').format('YYYY-MM-DD HH:mm:ss'), timespan_end: now.add(4, 'day').format('YYYY-MM-DD HH:mm:ss'), invited: true, joined: false }),
        item({ id: 3, name: 'On now', timespan_start: soon, timespan_end: later, is_creator: true }),
      ],
    })
    expect(html).toContain('href="/competitions/casual/new"')
    const order = ['On now', 'Next one', 'Old one'].map((n) => html.indexOf(n))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(html).toContain('You&#39;re invited')
    expect(html).toContain('Made by you')
    expect(html).toContain('2 climbers')
  })

  it('says when the next one can be made, instead of offering Create', async () => {
    const html = await list({ can_create: false, next_create_at: '2027-01-20T10:00:00+00:00', comps: [] })
    expect(html).not.toContain('href="/competitions/casual/new"')
    expect(html).toContain('data-test="casual-next-create"')
    expect(html).toContain('data-test="casual-none"')
  })
})

describe('the create form', () => {
  const grades = [
    { id: 31, name: '7a', score: 700 },
    { id: 32, name: 'project', score: 0 },
    { id: 30, name: '6a', score: 400 },
  ]
  const createForm = () => {
    useGymStore(pinia).setGymid(7)
    return mount(CreateCasualCompPage, {}, () => {
      queryClient.setQueryData(['profile', 7], { grades })
      queryClient.setQueryData(['gyms'], { gyms: [{ id: 7, name: 'Kallio' }] })
      queryClient.setQueryData(['casual-comps'], { comps: [], can_create: true })
    })
  }
  const optionsOf = (html, test) => {
    const select = html.match(new RegExp(`<select[^>]*data-test="${test}"[^>]*>([\\s\\S]*?)</select>`))?.[1] ?? ''
    return [...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1].trim())
  }

  it('offers scoring by grade', async () => {
    const html = await createForm()
    expect(html).toMatch(/role="radio"[^>]*>By grade<\/button>/)
  })

  it('lists the grades for the range, easiest first', async () => {
    const html = await createForm()
    expect(optionsOf(html, 'casual-grade-min')).toEqual(['Any', '6a', '7a'])
    expect(optionsOf(html, 'casual-grade-max')).toEqual(['Any', '6a', '7a'])
  })
})
