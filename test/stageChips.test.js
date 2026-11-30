import { describe, it, expect, vi } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import messages from '../src/js/i18n/messages.js'
import StageChips from '../src/components/comps/StageChips.vue'
import { selectEmit, compStageList, problemStageId } from '../src/js/helpers/compStages.js'

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'locked' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }

const render = (props) => {
  const app = createSSRApp({ render: () => h(StageChips, props) })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages }))
  return renderToString(app)
}

describe('StageChips', () => {
  it('renders nothing for fewer than two stages', async () => {
    expect(await render({ stages: [Q], modelValue: 31 })).not.toContain('data-test="stage-chips"')
    expect(await render({ stages: [], modelValue: null })).not.toContain('stage-chips')
  })

  it('renders a group with one button per stage and the closed label', async () => {
    const html = await render({ stages: [Q, F], modelValue: 32 })
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Stage"')
    expect(html).toContain('data-test="stage-chips"')
    expect(html.match(/<button type="button"/g)).toHaveLength(2)
    expect(html).toContain('Qualifying (closed)')
    expect(html).not.toContain('Final (closed)')
  })

  it('marks only the chosen chip pressed, also for a string id', async () => {
    for (const modelValue of [32, '32']) {
      const html = await render({ stages: [Q, F], modelValue })
      expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
      expect(html.match(/aria-pressed="false"/g)).toHaveLength(1)
      expect(html.indexOf('aria-pressed="false"')).toBeLessThan(html.indexOf('aria-pressed="true"'))
    }
  })

  it('gives the chosen chip a text colour paired with its background in both themes', async () => {
    const html = await render({ stages: [Q, F], modelValue: 32 })
    expect(html).toMatch(/class="[^"]*bg-gray-200 text-gray-900 dark:bg-gray-600 dark:text-white[^"]*"[^>]*aria-pressed="true"/)
    // The unchosen chip has no background of its own: it keeps the page's text colour.
    expect(html).toMatch(/class="px-3 py-1 rounded-full border text-sm"[^>]*aria-pressed="false"/)
  })

  it('emits the stage own id when tapped (no test-utils: the handler is the pure selectEmit)', () => {
    const emit = vi.fn()
    selectEmit(emit, F)
    expect(emit).toHaveBeenCalledWith('update:modelValue', 32)
  })
})

describe('compStages edge cases', () => {
  it('problemStageId on an empty list is null, not a throw', () => {
    expect(problemStageId({}, [])).toBeNull()
  })
  it('sorts non-numeric ids deterministically', () => {
    const list = compStageList({ stages: [{ id: 'b', sort: 1 }, { id: 'a', sort: 1 }] })
    expect(list.map((s) => s.id)).toEqual(['a', 'b'])
  })
})
