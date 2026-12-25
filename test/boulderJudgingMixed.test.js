import { describe, it, expect, vi } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'
import { queryClient } from '@js/queryClient'

vi.mock('@js/api.js', () => ({ webendpoint: '', endpoint: '', default: {} }))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() } } }))

const BoulderJudging = (await import('../src/components/judging/BoulderJudging.vue')).default

const route = (id, num, stage_id) => ({ id, tag: `B${num}`, pivot: { num, stage_id, checkpoints: [{ id: 1 }, { id: 2 }] } })
const stub = (name) => ({ name, inheritAttrs: false, setup(_, { attrs, slots }) { return () => h('div', { 'data-stub': name, ...attrs }, Object.values(slots).map((s) => s())) } })

const render = async (comp) => {
  const app = createSSRApp({ render: () => h(BoulderJudging, { comp }) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  ;['f7-list', 'f7-list-input', 'f7-list-item', 'f7-block'].forEach((n) => app.component(n, stub(n)))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}
const picker = 'data-test="checkpoint-picker"'
const stages = (a, b) => [
  { id: 10, name: 'Qualifying', scoring_type: null, effective_type: a },
  { id: 11, name: 'Final', scoring_type: b === a ? null : b, effective_type: b },
]

describe('BoulderJudging in a mixed staged comp', () => {
  it('unmixed checkpoint comp: picker only, ascent form hidden (unchanged)', async () => {
    const html = await render({ id: 1, tyyppi: 'checkpoint_points', problems: [route(1, 1, null)] })
    expect(html).toContain(picker)
    expect(html).not.toContain('mb-2 p-0')
  })
  it('unmixed non-checkpoint comp: ascent form only', async () => {
    const html = await render({ id: 1, tyyppi: 'variable_points', problems: [route(1, 1, null)] })
    expect(html).not.toContain(picker)
    expect(html).toContain('mb-2 p-0')
  })
  it('Qualifying variable_points + Final checkpoint_points: both, picker lists only Final routes', async () => {
    const html = await render({
      id: 1, tyyppi: 'variable_points', stages: stages('variable_points', 'checkpoint_points'),
      problems: [route(1, 1, 10), route(2, 2, 11)],
    })
    expect(html).toContain(picker)
    expect(html).toContain('mb-2 p-0')
    expect(html).toContain('>2 B2<')
    expect(html).not.toContain('>1 B1<')
  })
  it('no checkpoint stage: no picker', async () => {
    const html = await render({
      id: 1, tyyppi: 'variable_points', stages: stages('variable_points', 'fixed_points_best_n'),
      problems: [route(1, 1, 10), route(2, 2, 11)],
    })
    expect(html).not.toContain(picker)
  })
})
