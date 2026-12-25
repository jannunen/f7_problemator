import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'fs'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { pinia } from '../src/js/stores/index.js'

// No DOM in this test setup: the entry components are server-rendered with
// Framework7's components stubbed, and the HTML inspected.
// The helpers barrel pulls in auth/browser-only code; the rows only need
// right() from it. The api module needs real functions now too: saveCheckpoint/
// deleteCheckpoint/getCompResults/getPointsPerRoute/saveTick/
// deleteTickByProblem/ranking all go through mutations.js/queryKeys.js
// (real, unmocked, so their own onSuccess cache patches and queryFn bodies
// run for real) rather than through a Vuex dispatch stand-in, as
// saveTick/deleteTickByProblem used to before Task 5 of the Activity-group
// migration plan moved them off Vuex too. `ranking` is mocked only because
// saveTick/publicSaveTick's real onSuccess calls useRankingsStore(pinia).
// fetchRankings(), which would otherwise hit this unmocked endpoint.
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

import api from '@js/api.js'
import { f7 } from 'framework7-vue'
import { queryClient } from '@js/queryClient'

const CompetitionEntry = (await import('../src/components/comps/CompetitionEntry.vue')).default
const PublicCompetitionEntry = (await import('../src/components/comps/PublicCompetitionEntry.vue')).default
const CheckpointLadder = (await import('../src/components/comps/CheckpointLadder.vue')).default
const PButton = (await import('../src/components/PButton.vue')).default

// climber moved off Vuex (this plan's Task 1): CompetitionEntry.vue and
// PublicCompetitionEntry.vue now read it from the Pinia climber store via a
// bare useClimberStore(), which resolves against whatever Pinia considers
// "active". Seeding it once here, through the real shared `pinia` instance,
// both supplies the point_entry_key the public rows below need and — as a
// side effect of passing that instance explicitly — makes it Pinia's active
// instance for the bare calls inside the rendered components.
useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

// A stub that keeps its props/attrs visible as attributes and renders every
// slot. onRender (optional) receives what the slots rendered.
const stub = (name, onRender) => ({
  name,
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      const children = Object.values(slots).map((s) => s())
      if (onRender) onRender(children)
      return h('div', { 'data-stub': name, ...attrs }, children)
    }
  },
})
const F7 = ['f7-popup', 'f7-page', 'f7-navbar', 'f7-nav-right', 'f7-link', 'f7-block', 'f7-block-title',
  'f7-list', 'f7-list-item', 'f7-swipeout-actions', 'f7-swipeout-button', 'f7-stepper',
  'f7-toolbar', 'f7-tabs', 'f7-tab']

const problem = (id, num) => ({ id, tag: `B00${num}`, colour: { code: '#e11d48', textcolor: '#fff' }, pivot: { num, max_points: 100 } })
const makeComp = (tyyppi, userticks = {}) => ({
  id: 9,
  tyyppi,
  name: 'Test comp',
  timespan_start: null,
  timespan_end: null,
  userticks,
  problems: [problem(1, 1), problem(2, 2)],
  categories: [],
  paidregistrations: [],
  judges: [],
  nbest: 3,
})

const render = async (Component, comp, locale = 'en', { onRow = null, routeStats = null } = {}) => {
  // The real app-wide singleton (matching app.js's own
  // app.use(VueQueryPlugin, { queryClient }) installation), not a fresh
  // instance: mutations.js's saveCheckpoint/deleteCheckpoint/
  // getPointsPerRoute/saveTick/deleteTickByProblem onSuccess all import and
  // write to this exact singleton directly (not through Vue's
  // provide/inject), so a fresh instance here would never see their
  // writes. Cleared (not just overwritten) per render so unrelated test
  // cases don't leak into each other, then re-seeded with this render's own
  // `comp` under the key the real SingleCompetitionPage.vue/
  // PublicSingleCompetitionPage.vue would cache it under.
  const queryKeyName = Component === PublicCompetitionEntry ? 'public-competition' : 'competition'
  queryClient.clear()
  queryClient.setQueryData([queryKeyName, comp.id], comp)
  // useQuery reads a cache hit synchronously on mount regardless of its
  // `enabled` value, so seeding this here (rather than waiting on the
  // mocked api.getCompRouteStats promise, which this single-pass
  // renderToString never awaits) is what makes the route-stats rows
  // observable in a server-rendered snapshot.
  if (routeStats != null) {
    queryClient.setQueryData(['comp-route-stats', comp.id], routeStats)
  }
  const app = createSSRApp({ render: () => h(Component, { comp }) })
  app.use(VueQueryPlugin, { queryClient })
  // missingWarn: the sport row's placeholder is the untranslated literal t('Enter points').
  app.use(createI18n({ legacy: false, locale, fallbackLocale: 'en', messages, missingWarn: false }))
  F7.forEach((n) => app.component(n, stub(n, n === 'f7-list-item' ? onRow : null)))
  app.config.warnHandler = () => {}
  // drop Vue's SSR fragment/slot markers so the HTML reads plainly
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}
const count = (html, needle) => html.split(needle).length - 1
const ticked = { 1: { problemid: 1, tries: 0, tries_bonus: 0 } }

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())

describe.each([['CompetitionEntry', CompetitionEntry], ['PublicCompetitionEntry', PublicCompetitionEntry]])('%s rows', (_, Component) => {
  it('the button says Save, translated', async () => {
    const en = await render(Component, makeComp('fixed_points_best_n'))
    expect(en).toContain('>Save</button>')
    expect(en).not.toMatch(/>\s*tick\s*</)
    const fi = await render(Component, makeComp('fixed_points_best_n'), 'fi')
    expect(fi).toContain('>Tallenna</button>')
  })

  it.each(['fixed_points_best_n', 'variable_points', 'predefined_plus_flashcomp'])('every tries stepper has min 1 (%s)', async (tyyppi) => {
    const html = await render(Component, makeComp(tyyppi))
    const steppers = count(html, 'data-stub="f7-stepper"')
    expect(steppers).toBeGreaterThan(0)
    expect(count(html, 'min="1"')).toBe(steppers)
  })

  it('ifsc_2024_bouldering renders a ladder per problem, not steppers', async () => {
    const html = await render(Component, makeComp('ifsc_2024_bouldering'))
    expect(count(html, 'data-stub="f7-stepper"')).toBe(0)
    expect(count(html, 'data-test="ladder"')).toBe(2)
    expect(html).toContain('Low zone')
    expect(html).toContain('High zone')
  })

  it('a ladder beside a Save button gets the row to itself (the buttons go under it)', async () => {
    const ifsc = await render(Component, makeComp('ifsc_2024_bouldering'))
    expect(count(ifsc, 'comp-row--ladder ') + count(ifsc, 'comp-row--ladder"')).toBe(2)
    expect(count(ifsc, 'comp-row--ladder-stacked')).toBe(ifsc.includes('>Save</button>') ? 2 : 0)
    // the signed-in checkpoint row has no Save button; the public one does
    const checkpoints = await render(Component, makeComp('checkpoint_points'))
    expect(count(checkpoints, 'comp-row--ladder ') + count(checkpoints, 'comp-row--ladder"')).toBe(2)
    expect(count(checkpoints, 'comp-row--ladder-stacked')).toBe(checkpoints.includes('>Save</button>') ? 2 : 0)
    // other comp types keep the ordinary row
    expect(await render(Component, makeComp('fixed_points_best_n'))).not.toContain('comp-row--ladder')
  })

  it('an old tick stored with 0 tries shows 1 in the stepper', async () => {
    const html = await render(Component, makeComp('fixed_points_best_n', ticked))
    expect(html).not.toContain('value="0"')
  })

  it('trash only on ticked rows, with an accessible name and the new hint', async () => {
    const html = await render(Component, makeComp('fixed_points_best_n', ticked))
    expect(count(html, 'data-test="delete-ascent"')).toBe(1)
    expect(html).toContain('aria-label="Delete ascent"')
    expect(html).toContain('>trash</i>')
    expect(html).toContain('Swipe left, or tap the trash can, to delete an ascent')
    // swipe delete is still there for every route
    expect(count(html, 'data-stub="f7-swipeout-button"')).toBe(2)
  })

  it('no trash when nothing is ticked', async () => {
    const html = await render(Component, makeComp('fixed_points_best_n'))
    expect(html).not.toContain('data-test="delete-ascent"')
  })

  it('no trash on checkpoint comps, even when ticked', async () => {
    const html = await render(Component, makeComp('checkpoint_points', ticked))
    expect(html).not.toContain('data-test="delete-ascent"')
    expect(html).toContain('Swipe left to delete an ascent')
  })
})

// No DOM to click: each list row's rendered vnodes are kept, and a test calls
// the handlers the template wired onto the ladder / input / Save button.
const walk = (nodes, out = []) => {
  for (const n of [nodes].flat(Infinity)) {
    if (n == null || typeof n !== 'object') continue
    out.push(n)
    if (Array.isArray(n.children)) walk(n.children, out)
  }
  return out
}
const renderLive = async (comp, { Component = CompetitionEntry } = {}) => {
  const rows = []
  // There is no real DOM here to re-render after a cache patch (this is a
  // single renderToString pass; see render() above), so `comp` itself —
  // the exact object handed to the component as its `comp` prop — is
  // mutated directly here, standing in for what a live useQuery observer
  // bound to `props.comp` would have re-rendered the component with once
  // mutations.saveTick/deleteTickByProblem's REAL onSuccess (exercised for
  // real below, via the mocked api.saveTick/api.deleteTickByProblem) patched
  // the ['competition'|'public-competition', compid] query cache.
  // useCheckpointLadders.js's `comp()?.userticks` (comp is a getter,
  // `() => props.comp`) reads this live on every call — e.g. to decide undo
  // vs top on a ladder's next action — so without this the ladder would
  // keep acting on stale userticks for the rest of this render.
  const patchUserticks = (tick) => {
    comp.userticks = { ...comp.userticks, [tick.problemid]: tick }
  }
  const removeUsertick = (problemid) => {
    const rest = { ...comp.userticks }
    delete rest[problemid]
    comp.userticks = rest
  }
  api.saveTick.mockReset()
  api.deleteTickByProblem.mockReset()
  // Mirrors what the real endpoint returns: {problem, tick, new_badges}.
  // Only a real tick (ticktype 'tick') lands in userticks — a try/project
  // never does, matching mutations.saveTick's own ticktype branch.
  api.saveTick.mockImplementation(async (payload) => {
    const tick = { problemid: payload.problemid, tries: payload.tries, tries_bonus: payload.tries_bonus, sport_points: payload.sport_points }
    if (payload.ticktype === 'tick') patchUserticks(tick)
    return { problem: { id: payload.problemid }, tick, new_badges: [] }
  })
  api.deleteTickByProblem.mockImplementation(async (payload) => {
    removeUsertick(payload.problemid)
    return { message: 'ok' }
  })
  const saveCheckpoint = vi.fn(async (p) => ({ ok: true, applied: true, checkpoint: p.checkpoint, attempts: p.attempts ?? 0, zone_tries: p.zone_tries ?? {} }))
  api.saveCheckpoint.mockReset()
  api.saveCheckpoint.mockImplementation((payload) => saveCheckpoint(payload))
  const html = await render(Component, comp, 'en', { onRow: (vnodes) => rows.push(vnodes) })
  const ladder = (pid) => walk(rows).find((n) => n.type === CheckpointLadder && n.props?.problem?.id === pid).props
  // Rows that have a problem in them, in the page's order (problem 1, problem 2).
  const problemRows = rows.filter((r) => walk(r).some((n) => n.type === PButton || n.type === CheckpointLadder))
  const input = (i) => walk(problemRows[i]).find((n) => n.type === 'input').props
  const saveButton = (i) => walk(problemRows[i]).find((n) => n.type === PButton).props
  const trash = (i) => walk(problemRows[i]).find((n) => n.props?.['data-test'] === 'delete-ascent').props
  return { html, ladder, input, saveButton, trash, saveTick: api.saveTick, saveCheckpoint: api.saveCheckpoint, deleteTickByProblem: api.deleteTickByProblem }
}
const sportComp = () => ({
  ...makeComp('sport'),
  problems: [1, 2].map((n) => ({ ...problem(n, n), pivot: { num: n, max_points: 100, bind_to_category: 1 } })),
  paidregistrations: [{ id: 5, pivot: { serieid: 1 } }],
})
const ADDITIVE_TYPES = ['ifsc_2018_bouldering', 'traditional', 'flashcomp']
const RUNG_TYPES = ['ifsc_2024_bouldering', ...ADDITIVE_TYPES]

// A partial height is a checkpoint score, not a tick: it has to come back after a reload.
describe.each([['CompetitionEntry', CompetitionEntry], ['PublicCompetitionEntry', PublicCompetitionEntry]])('%s: sport field on load', (_, Component) => {
  const pointsValues = (html) => [...html.matchAll(/<input value="([^"]*)"[^>]*placeholder="Enter points"/g)].map((m) => m[1])
  const inputs = (html) => [...html.matchAll(/<input([^>]*)placeholder="Enter points"/g)].map((m) => m[1])

  it('a saved score with no tick shows in the field', async () => {
    const html = await render(Component, { ...sportComp(), my_checkpoint_scores: { 1: 25.25 } })
    expect(pointsValues(html)).toEqual(['25.25'])
    expect(inputs(html)[1]).not.toContain('value=')
  })

  it('a tick wins over a saved score', async () => {
    const comp = { ...sportComp(), userticks: { 1: { problemid: 1, tries: 1, tries_bonus: 0, sport_points: 1000 } }, my_checkpoint_scores: { 1: 25.25 } }
    const html = await render(Component, comp)
    expect(pointsValues(html)).toEqual(['TOP'])
  })

  it('neither a tick nor a score leaves the field empty', async () => {
    const html = await render(Component, { ...sportComp(), my_checkpoint_scores: {} })
    expect(inputs(html)).toHaveLength(2)
    inputs(html).forEach((attrs) => expect(attrs).not.toContain('value='))
  })
})

// Tops saved by the old stepper UI: no checkpoint row, the counts are on the tick only.
describe.each([
  ['CompetitionEntry', CompetitionEntry],
  ['PublicCompetitionEntry', PublicCompetitionEntry],
])('%s: correcting a Top saved before the ladders', (_, Component) => {
  it.each(ADDITIVE_TYPES)('%s keeps the tick\'s own tries_bonus', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi, { 1: { problemid: 1, tries: 5, tries_bonus: 2 } }), { Component })
    live.ladder(1).onEdit(2, 4)
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 4, tries_bonus: 2 })
  })

  // Unusable old zones (above the tries) are not loaded, so nothing holds the correction up.
  it('ifsc_2024_bouldering: the top tick is saved without the old zone fields', async () => {
    const legacy = { 1: { problemid: 1, tries: 5, tries_bonus: 0, attempts_low_zone: 3, attempts_high_zone: 6 } }
    const live = await renderLive(makeComp('ifsc_2024_bouldering', legacy), { Component })
    live.ladder(1).onEdit(3, 2)
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(1), { timeout: 2000 })
    const payload = live.saveTick.mock.calls[0][0]
    expect(payload).toMatchObject({ problemid: 1, tries: 2 })
    expect(payload).not.toHaveProperty('attempts_low_zone')
    expect(payload).not.toHaveProperty('attempts_high_zone')
  })

  it('ifsc_2024_bouldering: a Top correction writes the old zone counts, not the corrected tries', async () => {
    const legacy = { 1: { problemid: 1, tries: 5, tries_bonus: 0, attempts_low_zone: 2, attempts_high_zone: 3 } }
    const live = await renderLive(makeComp('ifsc_2024_bouldering', legacy), { Component })
    live.ladder(1).onEdit(3, 4)
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(live.saveCheckpoint.mock.calls.at(-1)[0]).toMatchObject({ problemid: 1, checkpoint: 2, attempts: 4, zone_tries: { 1: 2, 2: 3 }, replace: true })
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 4 })
    expect(live.saveTick.mock.calls[0][0]).not.toHaveProperty('attempts_high_zone')
  })
})

describe('CompetitionEntry: partial credit vs a genuine top', () => {
  it.each(ADDITIVE_TYPES)('%s renders a Bonus + Top ladder per problem, not the stepper pair', async (tyyppi) => {
    const html = await render(CompetitionEntry, makeComp(tyyppi))
    expect(count(html, 'data-stub="f7-stepper"')).toBe(0)
    expect(count(html, 'data-test="ladder"')).toBe(2)
    expect(count(html, 'data-test="rung-1"')).toBe(2)
    expect(html).not.toContain('data-test="rung-2"')
    expect(html).toContain('Bonus')
  })

  it.each(RUNG_TYPES)('%s has no Save button and no trash, even when ticked', async (tyyppi) => {
    const html = await render(CompetitionEntry, makeComp(tyyppi, ticked))
    expect(html).not.toContain('>Save</button>')
    expect(html).not.toContain('data-test="delete-ascent"')
    expect(html).toContain('Swipe left to delete an ascent')
  })

  it.each(['traditional', 'ifsc_2018_bouldering'])('%s shows the fixed bonus and top points', async (tyyppi) => {
    const html = await render(CompetitionEntry, makeComp(tyyppi))
    expect(html).toContain('aria-label="Bonus, 3 points, trying now, 0 tries so far"')
    expect(html).toContain('aria-label="Top, 25 points, not reached"')
  })

  it('flashcomp shows no points on its rungs (they depend on the tries), rather than a 0', async () => {
    const html = await render(CompetitionEntry, makeComp('flashcomp'))
    expect(html).not.toContain('ladder__points')
    expect(html).toContain('aria-label="Bonus, trying now, 0 tries so far"')
    expect(html).toContain('aria-label="Top, not reached"')
  })

  it('the old ifsc_2024_bouldering zone ladder plumbing is gone', () => {
    const src = readFileSync(new URL('../src/components/comps/CompetitionEntry.vue', import.meta.url), 'utf8')
    expect(src).not.toMatch(/zoneLadderFor|setZoneLadderState|onZoneLadderAction|zoneLadders|helpers\/zoneLadder/)
  })

  it.each(RUNG_TYPES)('tapping Top on a %s ladder saves a real tick for that problem', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi))
    await live.ladder(2).onTop()
    expect(live.saveTick).toHaveBeenCalledTimes(1)
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 2, tries: 1, ticktype: 'tick' })
    // The regression this task's review caught: a tick write used to be a
    // silent no-op on the ['competition', compid] query cache (see
    // store.tickCompetitionCache.test.js for the store-level proof of the
    // real bridge). This checks the fake action mirrors that same contract.
    expect(queryClient.getQueryData(['competition', 9]).userticks).toHaveProperty('2')
  })

  it.each(RUNG_TYPES)('reaching only the first %s rung saves a checkpoint, never a tick', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onReached()
    await vi.waitFor(() => expect(live.saveCheckpoint).toHaveBeenCalled(), { timeout: 2000 })
    expect(live.saveCheckpoint.mock.calls.at(-1)[0]).toMatchObject({ compid: 9, problemid: 1, checkpoint: 1 })
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it.each(ADDITIVE_TYPES)('%s: a Top tapped directly carries tries_bonus = tries', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    await l.onTop()
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 2, tries_bonus: 2 })
  })

  it.each(ADDITIVE_TYPES)('%s: a Top after the bonus carries the bonus tries', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onReached()
    l.onTry()
    await l.onTop()
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 2 })
  })

  it.each(ADDITIVE_TYPES)('%s: correcting the bonus after a Top saves the tick again', async (tyyppi) => {
    const live = await renderLive(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onTry()
    await l.onTop()
    l.onEdit(1, 2)
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(live.saveTick.mock.calls[1][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 2 })
  })

  it('ifsc_2024_bouldering: the top tick keeps its old tries_bonus, and a zone correction does not save it again', async () => {
    const live = await renderLive(makeComp('ifsc_2024_bouldering'))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onTry()
    await l.onTop()
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 0 })
    l.onEdit(1, 2)
    await vi.waitFor(() => expect(live.saveCheckpoint.mock.calls.some((c) => c[0].replace)).toBe(true), { timeout: 2000 })
    expect(live.saveTick).toHaveBeenCalledTimes(1)
  })

  it('sport keeps its points field', async () => {
    const html = await render(CompetitionEntry, sportComp())
    expect(count(html, 'placeholder="Enter points"')).toBe(2)
    expect(count(html, '>Save</button>')).toBe(2)
  })

  it('sport: saving a height below the top saves the score, not a tick', async () => {
    const live = await renderLive(sportComp())
    live.input(0).onChange({ target: { value: '25.5' } })
    await live.saveButton(0).onClick()
    await vi.waitFor(() => expect(live.saveCheckpoint).toHaveBeenCalledTimes(1))
    expect(live.saveCheckpoint.mock.calls[0][0]).toEqual({ compid: 9, problemid: 1, score: 25.5 })
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it.each([['33+', 33.25], ['33-', 32.75], ['25,5', 25.5]])('sport: %s is saved as the score %s, as the backend parses it', async (raw, score) => {
    const live = await renderLive(sportComp())
    live.input(0).onChange({ target: { value: raw } })
    await live.saveButton(0).onClick()
    expect(live.saveCheckpoint).toHaveBeenCalledTimes(1)
    expect(live.saveCheckpoint.mock.calls[0][0]).toEqual({ compid: 9, problemid: 1, score })
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it('sport: lowering a topped route deletes its tick, then saves the score', async () => {
    const comp = { ...sportComp(), userticks: { 1: { problemid: 1, tries: 1, tries_bonus: 0, sport_points: 1000 } } }
    const live = await renderLive(comp)
    live.input(0).onChange({ target: { value: '33+' } })
    await live.saveButton(0).onClick()
    expect(live.deleteTickByProblem).toHaveBeenCalledTimes(1)
    expect(live.deleteTickByProblem.mock.calls[0][0]).toMatchObject({ problemid: 1 })
    expect(live.saveCheckpoint.mock.calls[0][0]).toEqual({ compid: 9, problemid: 1, score: 33.25 })
    expect(live.deleteTickByProblem.mock.invocationCallOrder[0]).toBeLessThan(live.saveCheckpoint.mock.invocationCallOrder[0])
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it('sport: a lower height on an untopped route deletes nothing', async () => {
    const live = await renderLive(sportComp())
    live.input(0).onChange({ target: { value: '20' } })
    await live.saveButton(0).onClick()
    expect(live.deleteTickByProblem).not.toHaveBeenCalled()
  })

  it.each(['', 'abc'])('sport: Save on %j saves nothing', async (raw) => {
    const live = await renderLive(sportComp())
    live.input(0).onChange({ target: { value: raw } })
    await live.saveButton(0).onClick()
    expect(live.saveCheckpoint).not.toHaveBeenCalled()
    expect(live.saveTick).not.toHaveBeenCalled()
    expect(live.deleteTickByProblem).not.toHaveBeenCalled()
  })

  it('sport: saving the top (1000) saves a real tick', async () => {
    const live = await renderLive(sportComp())
    live.input(1).onChange({ target: { value: '1000' } })
    live.saveButton(1).onClick()
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(1))
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 2, sport_points: '1000' })
    expect(live.saveCheckpoint).not.toHaveBeenCalled()
  })
})

describe('PublicCompetitionEntry: partial credit vs a genuine top', () => {
  const livePublic = (comp) => renderLive(comp, { Component: PublicCompetitionEntry })

  it.each(ADDITIVE_TYPES)('%s renders a Bonus + Top ladder per problem, not the stepper pair', async (tyyppi) => {
    const html = await render(PublicCompetitionEntry, makeComp(tyyppi))
    expect(count(html, 'data-stub="f7-stepper"')).toBe(0)
    expect(count(html, 'data-test="ladder"')).toBe(2)
    expect(count(html, 'data-test="rung-1"')).toBe(2)
    expect(html).not.toContain('data-test="rung-2"')
    expect(html).toContain('Bonus')
  })

  it.each(RUNG_TYPES)('%s has no Save button and no trash, even when ticked', async (tyyppi) => {
    const html = await render(PublicCompetitionEntry, makeComp(tyyppi, ticked))
    expect(html).not.toContain('>Save</button>')
    expect(html).not.toContain('data-test="delete-ascent"')
    expect(html).toContain('Swipe left to delete an ascent')
  })

  it('checkpoint_points keeps its read-only ladder and its Save button', async () => {
    const html = await render(PublicCompetitionEntry, makeComp('checkpoint_points'))
    expect(count(html, 'data-test="ladder"')).toBe(2)
    expect(count(html, '>Save</button>')).toBe(2)
    expect(count(html, 'comp-row--ladder-stacked')).toBe(2)
  })

  it.each(['traditional', 'ifsc_2018_bouldering'])('%s shows the fixed bonus and top points', async (tyyppi) => {
    const html = await render(PublicCompetitionEntry, makeComp(tyyppi))
    expect(html).toContain('aria-label="Bonus, 3 points, trying now, 0 tries so far"')
    expect(html).toContain('aria-label="Top, 25 points, not reached"')
  })

  it('flashcomp shows no points on its rungs (they depend on the tries), rather than a 0', async () => {
    const html = await render(PublicCompetitionEntry, makeComp('flashcomp'))
    expect(html).not.toContain('ladder__points')
    expect(html).toContain('aria-label="Bonus, trying now, 0 tries so far"')
    expect(html).toContain('aria-label="Top, not reached"')
  })

  it('the old ifsc_2024_bouldering zone ladder plumbing is gone, the read-only checkpoint ladder stays', () => {
    const src = readFileSync(new URL('../src/components/comps/PublicCompetitionEntry.vue', import.meta.url), 'utf8')
    expect(src).not.toMatch(/zoneLadderFor|setZoneLadderState|onZoneLadderAction|zoneLadders|helpers\/zoneLadder/)
    expect(src).toMatch(/:state="ladderFor\(prob\)"\s+readonly/)
  })

  it.each(RUNG_TYPES)('tapping Top on a %s ladder saves a real public tick for that problem, with the key', async (tyyppi) => {
    const live = await livePublic(makeComp(tyyppi))
    await live.ladder(2).onTop()
    expect(live.saveTick).toHaveBeenCalledTimes(1)
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 2, tries: 1, ticktype: 'tick', point_entry_key: 'k' })
    expect(queryClient.getQueryData(['public-competition', 9]).userticks).toHaveProperty('2')
  })

  it.each(RUNG_TYPES)('reaching only the first %s rung saves a public checkpoint with the key, never a tick', async (tyyppi) => {
    const live = await livePublic(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onReached()
    await vi.waitFor(() => expect(live.saveCheckpoint).toHaveBeenCalled(), { timeout: 2000 })
    expect(live.saveCheckpoint.mock.calls.at(-1)[0]).toMatchObject({ compid: 9, problemid: 1, checkpoint: 1, point_entry_key: 'k' })
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it.each(RUNG_TYPES)('undoing a %s Top deletes the public tick with the key', async (tyyppi) => {
    const live = await livePublic(makeComp(tyyppi))
    const l = live.ladder(1)
    await l.onTop()
    await live.ladder(1).onUndo()
    expect(live.deleteTickByProblem).toHaveBeenCalledTimes(1)
    expect(live.deleteTickByProblem.mock.calls[0][0]).toEqual({ problemid: 1, point_entry_key: 'k' })
  })

  it.each(ADDITIVE_TYPES)('%s: a Top after the bonus carries the bonus tries', async (tyyppi) => {
    const live = await livePublic(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onReached()
    l.onTry()
    await l.onTop()
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 2 })
  })

  it.each(ADDITIVE_TYPES)('%s: correcting the bonus after a Top saves the tick again', async (tyyppi) => {
    const live = await livePublic(makeComp(tyyppi))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onTry()
    await l.onTop()
    l.onEdit(1, 2)
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(live.saveTick.mock.calls[1][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 2 })
  })

  it('ifsc_2024_bouldering: the top tick keeps its old tries_bonus, and a zone correction does not save it again', async () => {
    const live = await livePublic(makeComp('ifsc_2024_bouldering'))
    const l = live.ladder(1)
    l.onTry()
    l.onTry()
    l.onTry()
    await l.onTop()
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 1, tries: 3, tries_bonus: 0 })
    l.onEdit(1, 2)
    await vi.waitFor(() => expect(live.saveCheckpoint.mock.calls.some((c) => c[0].replace)).toBe(true), { timeout: 2000 })
    expect(live.saveTick).toHaveBeenCalledTimes(1)
  })

  it('sport keeps its points field and its Save button', async () => {
    const html = await render(PublicCompetitionEntry, sportComp())
    expect(count(html, 'placeholder="Enter points"')).toBe(2)
    expect(count(html, '>Save</button>')).toBe(2)
  })

  it.each([['25.5', 25.5], ['33+', 33.25], ['33-', 32.75], ['25,5', 25.5]])('sport: %s is saved as the public score %s with the key, not a tick', async (raw, score) => {
    const live = await livePublic(sportComp())
    live.input(0).onChange({ target: { value: raw } })
    await live.saveButton(0).onClick()
    expect(live.saveCheckpoint).toHaveBeenCalledTimes(1)
    expect(live.saveCheckpoint.mock.calls[0][0]).toEqual({ compid: 9, problemid: 1, score, point_entry_key: 'k' })
    expect(live.saveTick).not.toHaveBeenCalled()
    expect(live.deleteTickByProblem).not.toHaveBeenCalled()
  })

  it('sport: lowering a topped route deletes its public tick first, then saves the score', async () => {
    const comp = { ...sportComp(), userticks: { 1: { problemid: 1, tries: 1, tries_bonus: 0, sport_points: 1000 } } }
    const live = await livePublic(comp)
    live.input(0).onChange({ target: { value: '33+' } })
    await live.saveButton(0).onClick()
    expect(live.deleteTickByProblem.mock.calls[0][0]).toEqual({ problemid: 1, point_entry_key: 'k' })
    expect(live.saveCheckpoint.mock.calls[0][0]).toEqual({ compid: 9, problemid: 1, score: 33.25, point_entry_key: 'k' })
    expect(live.deleteTickByProblem.mock.invocationCallOrder[0]).toBeLessThan(live.saveCheckpoint.mock.invocationCallOrder[0])
    expect(live.saveTick).not.toHaveBeenCalled()
  })

  it.each(['', 'abc'])('sport: Save on %j saves nothing', async (raw) => {
    const live = await livePublic(sportComp())
    live.input(0).onChange({ target: { value: raw } })
    await live.saveButton(0).onClick()
    expect(live.saveCheckpoint).not.toHaveBeenCalled()
    expect(live.saveTick).not.toHaveBeenCalled()
    expect(live.deleteTickByProblem).not.toHaveBeenCalled()
  })

  it('sport: saving TOP saves a real public tick with the key', async () => {
    const live = await livePublic(sportComp())
    live.input(1).onChange({ target: { value: 'TOP' } })
    live.saveButton(1).onClick()
    await vi.waitFor(() => expect(live.saveTick).toHaveBeenCalledTimes(1))
    expect(live.saveTick.mock.calls[0][0]).toMatchObject({ problemid: 2, sport_points: 'TOP', point_entry_key: 'k' })
    expect(live.saveCheckpoint).not.toHaveBeenCalled()
  })
})

describe('CompetitionEntry: around the rows', () => {
  const running = (over = {}) => ({ ...makeComp('fixed_points_best_n', ticked), location: 'Boulder Barn', compdate: '2026-06-15 10:00:00', ...over })

  it('names the competition once, with its id once', async () => {
    const html = await render(CompetitionEntry, running())
    expect(count(html, 'Test comp')).toBe(1)
    expect(count(html, '>ID<')).toBe(1)
    expect(count(html, '>9</dd>')).toBe(1)
  })

  it('lists what kind of competition it is, where, and how big', async () => {
    const html = await render(CompetitionEntry, running())
    expect(html).toContain('Fixed points, best N')
    expect(html).toContain('Best 3 count')
    expect(html).toContain('Boulder Barn')
    expect(html).toMatch(/<dt>Problems<\/dt><dd>2<\/dd>/)
  })

  it('says so when the location is not set', async () => {
    expect(await render(CompetitionEntry, running({ location: null }))).toContain('Location not set')
  })

  it('leaves the judging link to the page around it', async () => {
    const html = await render(CompetitionEntry, running({ judges: [{ id: 5 }] }))
    expect(html).not.toContain('judging')
  })

  it('keeps the tally with the clock, above the rows', async () => {
    const html = await render(CompetitionEntry, running())
    expect(html).toMatch(/ce-bar__count[^>]*>1<\/span><span[^>]*>\/2<\/span>/)
    expect(html.indexOf('data-test="comp-bar"')).toBeLessThan(html.indexOf('data-stub="f7-list-item"'))
  })

  it('no end time: says there is no limit instead of counting down', async () => {
    const html = await render(CompetitionEntry, running())
    expect(html).toContain('No time limit')
    expect(html).not.toContain('ce-bar__clock')
  })

  it('an end time: a clock, never negative', async () => {
    const html = await render(CompetitionEntry, running({ timespan_end: '2999-01-01 00:00:00' }))
    expect(html).toMatch(/ce-bar__clock[^>]*>\d\d:\d\d:\d\d</)
    expect(html).not.toContain('No time limit')
  })

  it('outside the tick window: a notice, and no rows to enter anything on', async () => {
    const html = await render(CompetitionEntry, running({ timespan_start: '2999-01-01 00:00:00' }))
    expect(html).toContain('data-test="comp-not-running"')
    expect(html).not.toContain('data-stub="f7-list-item"')
    expect(html).not.toContain('data-test="comp-bar"')
  })

  it('no problems yet: says so, and does not explain how to delete an ascent', async () => {
    const html = await render(CompetitionEntry, running({ problems: [] }))
    expect(html).toContain('data-test="comp-no-problems"')
    expect(html).not.toContain('to delete an ascent')
  })

  it('a ticked row is marked for a screen reader as well as by its icon', async () => {
    const html = await render(CompetitionEntry, running())
    expect(count(html, 'ce-row--ticked')).toBe(1)
    expect(count(html, '>check_circle</i><span class="sr-only">ticked</span>')).toBe(1)
  })
})

describe('CompetitionEntry: a save or a delete that fails says so', () => {
  const toasts = () => vi.spyOn(f7.notification, 'create')

  it('a tick that did not save', async () => {
    const live = await renderLive(makeComp('fixed_points_best_n'))
    const toast = toasts()
    live.saveTick.mockRejectedValueOnce(new Error('offline'))
    live.saveButton(0).onClick()
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Not saved.' })))
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Tick saved' }))
    toast.mockRestore()
  })

  it('a tick that did save still only says saved', async () => {
    const live = await renderLive(makeComp('fixed_points_best_n'))
    const toast = toasts()
    live.saveButton(0).onClick()
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Tick saved' })))
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Not saved.' }))
    toast.mockRestore()
  })

  it('an ascent that could not be deleted', async () => {
    const live = await renderLive(makeComp('fixed_points_best_n', ticked))
    const toast = toasts()
    live.deleteTickByProblem.mockRejectedValueOnce(new Error('offline'))
    live.trash(0).onClick()
    // the confirm dialog is mocked: answer it
    f7.dialog.confirm.mock.calls.at(-1)[2]()
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ subtitle: 'Could not delete the ascent. Try again.' })))
    toast.mockRestore()
  })
})

describe('CompetitionEntry: the last untranslated strings', () => {
  it('the swipe action and its confirmation are translated', async () => {
    const fi = await render(CompetitionEntry, makeComp('fixed_points_best_n'), 'fi')
    expect(fi).toContain('confirm-text="Oletko varma, että haluat poistaa tämän nousun?"')
    expect(fi).toContain('>Poista nousu</div>')
    expect(fi).not.toContain('Are you sure you want to delete this tick?')
  })

  it('the sport field is translated, and so is the name of its competition type', async () => {
    const fi = await render(CompetitionEntry, sportComp(), 'fi')
    expect(fi).toContain('placeholder="Syötä pisteet"')
    expect(fi).toContain('Köysi / liidi')
  })
})

describe('CompetitionEntry: route details per-problem stats', () => {
  const statsPayload = (overrides = {}) => ({
    total_participants: 12,
    participants_by_category: { 7: 5 },
    problems: {
      1: { total_ascents: 8, ascents_by_category: { 7: 3 } },
      2: { total_ascents: 0, ascents_by_category: {} },
    },
    ...overrides,
  })
  // climber 5 (seeded globally into the climber store above) in category 7.
  const withCategory = (comp) => ({ ...comp, paidregistrations: [{ id: 5, pivot: { serieid: 7 } }] })

  it('shows how many climbed, and both percentages, per route', async () => {
    const html = await render(CompetitionEntry, withCategory(makeComp('fixed_points_best_n')), 'en', { routeStats: statsPayload() })
    expect(html).toContain('8/12 climbed')
    expect(html).toContain('67% of everyone') // 8/12 rounds to 67%
    expect(html).toContain('60% of your category') // 3/5
  })

  it('a route nobody has climbed shows 0, not NaN', async () => {
    const html = await render(CompetitionEntry, withCategory(makeComp('fixed_points_best_n')), 'en', { routeStats: statsPayload() })
    expect(html).toContain('0/12 climbed')
    expect(html).toContain('0% of everyone')
    expect(html).not.toContain('NaN')
  })

  it('no category percent when nobody in the category is registered yet', async () => {
    const html = await render(CompetitionEntry, withCategory(makeComp('fixed_points_best_n')), 'en', {
      routeStats: statsPayload({ participants_by_category: {} }),
    })
    expect(html).toContain('of everyone')
    expect(html).not.toContain('of your category')
    expect(html).not.toContain('NaN')
  })

  it('no total percent when the competition has no participants yet', async () => {
    const html = await render(CompetitionEntry, withCategory(makeComp('fixed_points_best_n')), 'en', {
      routeStats: statsPayload({ total_participants: 0, participants_by_category: {} }),
    })
    expect(html).toContain('0/0 climbed')
    expect(html).not.toContain('of everyone')
    expect(html).not.toContain('NaN')
  })

  it('no stats row at all before the query has loaded', async () => {
    const html = await render(CompetitionEntry, withCategory(makeComp('fixed_points_best_n')))
    expect(html).not.toContain('data-test="route-stats"')
  })

  it('PublicCompetitionEntry does not show route stats', async () => {
    const html = await render(PublicCompetitionEntry, withCategory(makeComp('fixed_points_best_n')), 'en', { routeStats: statsPayload() })
    expect(html).not.toContain('data-test="route-stats"')
  })
})

// Mixed staged comp: Qualifying scored as variable_points (inherited), Final as
// fixed_points_best_n. Each route is entered by its own stage's type.
describe.each([['CompetitionEntry', CompetitionEntry], ['PublicCompetitionEntry', PublicCompetitionEntry]])('%s in a mixed staged comp', (_, Component) => {
  const mixedComp = (tyyppi = 'variable_points', stages) => ({
    ...makeComp(tyyppi),
    problems: [
      { ...problem(1, 1), pivot: { num: 1, max_points: 100, stage_id: 10 } },
      { ...problem(2, 2), pivot: { num: 2, max_points: 250, stage_id: 11 } },
    ],
    stages: stages ?? [
      { id: 10, name: 'Qualifying', scoring_type: null, effective_type: 'variable_points' },
      { id: 11, name: 'Final', scoring_type: 'fixed_points_best_n', effective_type: 'fixed_points_best_n' },
    ],
  })
  // A staged comp lists one stage's routes at a time (useCompStage), so each
  // stage is rendered on its own through current_stage_id.
  const inStage = (comp, stageId) => ({ ...comp, current_stage_id: stageId })
  it('shows the fixed-points badge only on the Final route', async () => {
    const final = await render(Component, inStage(mixedComp(), 11))
    expect(count(final, 'data-stub="f7-stepper"')).toBe(1)
    expect(final).toContain('>250<')
    const qualifying = await render(Component, inStage(mixedComp(), 10))
    expect(count(qualifying, 'data-stub="f7-stepper"')).toBe(1)
    expect(qualifying).not.toContain('>100<')
  })
  it('switching a route to the other stage changes its entry form', async () => {
    const comp = mixedComp('fixed_points_best_n', [
      { id: 10, name: 'Qualifying', scoring_type: null, effective_type: 'fixed_points_best_n' },
      { id: 11, name: 'Final', scoring_type: 'checkpoint_points', effective_type: 'checkpoint_points' },
    ])
    const final = await render(Component, inStage(comp, 11))
    expect(count(final, 'data-test="ladder"')).toBe(1)
    expect(count(final, 'data-stub="f7-stepper"')).toBe(0)
    const qualifying = await render(Component, inStage(comp, 10))
    expect(count(qualifying, 'data-test="ladder"')).toBe(0)
    expect(count(qualifying, 'data-stub="f7-stepper"')).toBe(1)
  })
  it('without effective_type the comp type applies to every route (unmixed unchanged)', async () => {
    const comp = { ...mixedComp(), stages: [{ id: 10, name: 'Q' }, { id: 11, name: 'F' }] }
    for (const stageId of [10, 11]) {
      const html = await render(Component, inStage(comp, stageId))
      expect(count(html, 'data-stub="f7-stepper"')).toBe(1)
      expect(html).not.toContain('>250<')
    }
  })
})
