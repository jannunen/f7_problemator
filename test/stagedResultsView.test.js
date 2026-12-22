import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import messages from '../src/js/i18n/messages.js'

// No DOM in this test setup: the results are server-rendered with
// Framework7's components stubbed, and the HTML inspected (as in
// compEntryRows.test.js).
vi.mock('@js/api.js', () => ({
  webendpoint: '',
  endpoint: '',
  default: { getCompResults: vi.fn(() => new Promise(() => {})) },
}))

import { queryClient } from '@js/queryClient'
const StagedResults = (await import('../src/components/comps/StagedResults.vue')).default
const ShowResults = (await import('../src/components/comps/ShowResults.vue')).default

const stub = (name) => ({
  name,
  inheritAttrs: false,
  setup: (_, { attrs, slots }) => () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s())),
})
const F7 = ['f7-link', 'f7-block', 'f7-toolbar', 'f7-tabs', 'f7-tab']

const render = async (Component, props, locale = 'en', seed = null) => {
  queryClient.clear()
  if (seed) await seed(queryClient)
  const app = createSSRApp({ render: () => h(Component, props) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale, fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}
const STAMP = dayjs('2026-11-30T10:00:00')
const count = (html, needle) => html.split(needle).length - 1
const rowOf = (html, name) => html.split('<tr').find((tr) => tr.includes(name)) ?? ''

const climber = (id, etunimi, sukunimi, team = '') => ({ id, etunimi, sukunimi, team, maa: 'FI' })
const QF = [
  { id: 31, name: 'Qualifying', sort: 1, status: 'locked' },
  { id: 32, name: 'Final', sort: 2, status: 'open' },
]
const overallEnvelope = (over = {}) => ({
  view: 'overall',
  comp: { id: 9, name: 'Test comp', tyyppi: 'checkpoint_points' },
  stage: null,
  stages: QF,
  columns: [
    { key: 'amountTops', label: 'Tops', kind: 'num' },
    { key: 'amountCheckpoints', label: 'Checkpoints', kind: 'num' },
    { key: 'score', label: 'Points', kind: 'score' },
  ],
  results: {
    12: {
      category: { id: 12, nimi: 'Women Open' },
      results: [
        { position: 1, tied: false, climber: climber(1, 'Ada', 'Lovelace', 'Team Rope'), score: 173.39999999999998, amountTops: 5, amountCheckpoints: 9, stage_id: 32, stage_position: 1 },
        { position: 2, tied: false, climber: climber(2, 'Grace', 'Hopper'), score: 0, amountTops: 0, amountCheckpoints: 1, stage_id: 31, stage_position: 7 },
      ],
    },
    3: {
      category: { id: 3, nimi: 'Men Open' },
      results: [
        { position: 1, tied: false, climber: climber(3, 'Alan', 'Turing'), score: 50, amountTops: 2, amountCheckpoints: 4, stage_id: 31, stage_position: 1 },
      ],
    },
  },
  ...over,
})

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())

describe('StagedResults', () => {
  it('test_overall_view_lists_categories_rows_columns_and_the_stage_reached', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9 })
    expect(html).toContain('data-test="staged-results"')
    expect(html).toContain('Women Open')
    expect(html).toContain('Men Open')
    // categories in ascending id order
    expect(html.indexOf('Men Open')).toBeLessThan(html.indexOf('Women Open'))
    for (const header of ['Pos', 'Name', 'Team', 'Tops', 'Checkpoints', 'Points', 'Stage']) {
      expect(html).toContain(`<th>${header}</th>`)
    }
    const ada = rowOf(html, 'Ada Lovelace')
    expect(ada).toContain('Team Rope')
    expect(ada).toContain('>Final<')
    expect(ada).toContain('>173.4<')
    const grace = rowOf(html, 'Grace Hopper')
    expect(grace).toContain('>Qualifying<')
    expect(grace).toContain('>0<')
    // the view buttons: Overall, then one per stage
    expect(html).toContain('data-test="stage-chips"')
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Overall<\/button>/)
    // results buttons carry plain stage names: '(closed)' is scoring-screen wording
    expect(html).toMatch(/<button[^>]*>Qualifying<\/button>/)
    expect(html).not.toContain('(closed)')
    expect(html).toMatch(/<button[^>]*>Final<\/button>/)
    expect(count(html, '<button')).toBe(3)
  })

  it('test_overall_view_in_finnish', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9 }, 'fi')
    for (const header of ['Sija', 'Nimi', 'Tiimi', 'Topit', 'Pisteet', 'Vaihe']) {
      expect(html).toContain(`<th>${header}</th>`)
    }
    expect(html).toMatch(/<button[^>]*>Kokonaistulos<\/button>/)
  })

  it('test_single_stage_envelope_has_no_view_buttons_and_no_stage_column', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope({ stages: [QF[0]] }), compid: 9 })
    expect(html).toContain('Ada Lovelace')
    expect(html).not.toContain('<button')
    expect(html).not.toContain('data-test="stage-chips"')
    expect(html).not.toContain('<th>Stage</th>')
  })

  it('test_stage_view_has_no_stage_column', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 31 }, 'en',
      (qc) => qc.setQueryData(['comp-results', 9, 31], stageEnvelope(QF[0])))
    expect(html).toContain('Ada Lovelace')
    expect(html).not.toContain('<th>Stage</th>')
  })

  it('test_empty_results_say_no_results_yet', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope({ results: [] }), compid: 9 })
    expect(html).toContain('data-test="staged-no-results"')
    expect(html).toContain('No results yet.')
    expect(html).not.toContain('<table')
    // the buttons stay, so another stage can be chosen
    expect(count(html, '<button')).toBe(3)
  })

  it('test_envelope_without_columns_shows_tops_and_points_from_olympic_points', async () => {
    const envelope = overallEnvelope({
      columns: undefined,
      results: {
        5: {
          category: { id: 5, nimi: 'Youth' },
          results: [{ position: 1, climber: climber(4, 'Linus', 'Torvalds'), amountTops: 3, olympicPoints: 88.80000000000001, stage_id: 31 }],
        },
      },
    })
    delete envelope.columns
    const html = await render(StagedResults, { envelope, compid: 9 })
    expect(html).toContain('<th>Tops</th>')
    expect(html).toContain('<th>Points</th>')
    expect(html).not.toContain('<th>Checkpoints</th>')
    const linus = rowOf(html, 'Linus Torvalds')
    expect(linus).toContain('>3<')
    expect(linus).toContain('>88.8<')
  })

  it('test_a_backend_only_column_prints_its_label', async () => {
    const envelope = overallEnvelope({ columns: [{ key: 'countedTops', label: 'Counted', kind: 'num' }] })
    const html = await render(StagedResults, { envelope, compid: 9 })
    expect(html).toContain('<th>Counted</th>')
  })
})

const stageEnvelope = (stage, over = {}) => overallEnvelope({
  view: 'stage',
  stage,
  results: {
    12: {
      category: { id: 12, nimi: 'Women Open' },
      results: [{ position: 1, tied: false, climber: climber(1, 'Ada', 'Lovelace'), score: 99, amountTops: 4, amountCheckpoints: 8, stage_id: stage.id }],
    },
  },
  ...over,
})

describe('StagedResults with a chosen stage', () => {
  it('test_a_chosen_stage_shows_its_own_response', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 32 }, 'en',
      (qc) => qc.setQueryData(['comp-results', 9, 32], stageEnvelope(QF[1])))
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Final<\/button>/)
    expect(rowOf(html, 'Ada Lovelace')).toContain('>99<')
    expect(html).not.toContain('Grace Hopper')
    expect(html).not.toContain('<th>Stage</th>')
  })

  it('test_a_chosen_stage_says_loading_until_it_answers_never_the_overall_table', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 32 })
    expect(html).toContain('data-test="staged-loading"')
    expect(html).toContain('Loading...')
    expect(html).not.toContain('<table')
    expect(html).not.toContain('Ada Lovelace')
    expect(html).not.toContain('data-test="staged-no-results"')
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Final<\/button>/)
  })

  it('test_a_failed_stage_request_says_so', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 32 }, 'en',
      (qc) => qc.fetchQuery({ queryKey: ['comp-results', 9, 32], queryFn: () => Promise.reject(new Error('stage_not_found')), retry: false }).catch(() => {}))
    expect(html).toContain('data-test="staged-load-failed"')
    expect(html).toContain('Could not load the results of this stage.')
    expect(html).not.toContain('data-test="staged-loading"')
    expect(html).not.toContain('<table')
  })

  it('test_a_vanished_stage_falls_back_to_overall', async () => {
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 77 })
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Overall<\/button>/)
    expect(html).toContain('Grace Hopper')
  })

  it('test_the_public_page_uses_the_public_route_even_before_the_key_arrives', async () => {
    // anonymous (no JWT), no key yet: the stage is read from the public key
    const html = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, public: true, pointEntryKey: null, initialStage: 32 }, 'en',
      (qc) => qc.setQueryData(['public-comp-results', 9, 32], stageEnvelope(QF[1])))
    expect(rowOf(html, 'Ada Lovelace')).toContain('>99<')
    expect(html).not.toContain('data-test="staged-loading"')
    // the signed-in page reads the signed-in key
    const signedIn = await render(StagedResults, { envelope: overallEnvelope(), compid: 9, initialStage: 32 }, 'en',
      (qc) => qc.setQueryData(['public-comp-results', 9, 32], stageEnvelope(QF[1])))
    expect(signedIn).toContain('data-test="staged-loading"')
  })
})

describe('ShowResults', () => {
  it('test_show_results_shows_the_last_update_line_above_the_staged_block', async () => {
    const staged = overallEnvelope()
    const html = await render(ShowResults, { type: 'checkpoint_points', lastUpdate: STAMP, results: staged.results, envelope: staged, compid: 9 })
    expect(html).toContain('Last update 2026-11-30 10:00.00')
    expect(html).toContain('next reload in')
    expect(html.indexOf('Last update')).toBeLessThan(html.indexOf('data-test="staged-results"'))
  })

  it('test_show_results_renders_the_staged_block_for_an_envelope_and_the_legacy_table_otherwise', async () => {
    const staged = overallEnvelope({ comp: { id: 9, tyyppi: 'ifsc_2024_bouldering' } })
    const stagedHtml = await render(ShowResults, {
      type: 'ifsc_2024_bouldering', lastUpdate: STAMP, results: staged.results, envelope: staged, compid: 9,
    })
    expect(stagedHtml).toContain('data-test="staged-results"')
    expect(stagedHtml).toContain('Ada Lovelace')
    expect(stagedHtml).not.toContain('No qualification results')
    expect(stagedHtml).not.toContain('Results update automatically')
    expect(stagedHtml).not.toContain('(closed)')

    // a staged points type: the staged block, not the legacy mixed table
    const points = overallEnvelope()
    const pointsHtml = await render(ShowResults, {
      type: 'checkpoint_points', lastUpdate: STAMP, results: points.results, envelope: points, compid: 9,
    })
    expect(pointsHtml).toContain('data-test="staged-results"')
    expect(pointsHtml).not.toContain('Results update automatically')

    const legacy = {
      cups: [], comp: { id: 9 }, categories: [],
      results: {
        4: { category: { id: 4, nimi: 'Legacy Cat' }, results: { 11: { id: 11, standing: 1, climber: climber(5, 'Old', 'Timer', 'T'), amountTops: 4, points: 400 } } },
      },
    }
    const legacyHtml = await render(ShowResults, {
      type: 'variable_points', lastUpdate: STAMP, results: legacy.results, envelope: legacy, compid: 9,
    })
    expect(legacyHtml).not.toContain('data-test="staged-results"')
    expect(legacyHtml).toContain('Results update automatically')
    expect(legacyHtml).toContain('Legacy Cat')
    expect(rowOf(legacyHtml, 'Old Timer')).toContain('400')

    // without the new props at all: today's template
    const bareHtml = await render(ShowResults, { type: 'variable_points', lastUpdate: STAMP, results: legacy.results })
    expect(bareHtml).toBe(legacyHtml)
  })
})
