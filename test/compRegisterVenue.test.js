import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { VueQueryPlugin } from '@tanstack/vue-query'
import messages from '../src/js/i18n/messages.js'
import { useClimberStore } from '../src/js/stores/climber.store.js'
import { pinia } from '../src/js/stores/index.js'

vi.mock('@js/helpers', async () => ({ right: (await import('../src/js/helpers/utils.js')).right, handleValidationErrors: () => '' }))
vi.mock('@js/api.js', () => ({ webendpoint: '', endpoint: '', default: {} }))
vi.mock('@js/api', () => ({ webendpoint: '', endpoint: '', default: {} }))
vi.mock('@helpers/socialAuth.js', () => ({ signInWith: vi.fn(), clearSupabaseSession: vi.fn() }))
vi.mock('framework7-vue', () => ({ f7: { dialog: { confirm: vi.fn() }, notification: { create: () => ({ open() {} }) } } }))

import { queryClient } from '@js/queryClient'
const CompetitionRegisterInfo = (await import('../src/components/comps/CompetitionRegisterInfo.vue')).default

useClimberStore(pinia).setFromProfile({ id: 5, point_entry_key: 'k' })

const makeComp = (over = {}) => ({
  id: 9,
  name: 'Hidden cup',
  location: 'Gym',
  compdate: '2099-01-01 10:00:00',
  timespan_start: null,
  timespan_end: null,
  registration_start: null,
  registration_end: null,
  categories: [{ id: 1, nimi: 'Open', compid: 9, pivot: { price: '10', memberprice: null }, participants: [] }],
  paidregistrations: [],
  unpaidregistrations: [],
  ...over,
})

const render = async (comp) => {
  const app = createSSRApp({ render: () => h(CompetitionRegisterInfo, { comp }) })
  app.use(VueQueryPlugin, { queryClient })
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages, missingWarn: false }))
  app.config.warnHandler = () => {}
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}

beforeAll(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
afterAll(() => vi.useRealTimers())

describe('CompetitionRegisterInfo, hidden comps', () => {
  it('hidden without adhoc entry: venue message instead of Register', async () => {
    const html = await render(makeComp({ ispublic: 0, adhocentry: 0 }))
    expect(html).toContain('data-test="comp-contact-venue"')
    expect(html).toContain('Contact the competition venue for registration.')
    expect(html).not.toContain('cat__register')
  })
  it('hidden with adhoc entry registers as usual', async () => {
    const html = await render(makeComp({ ispublic: 0, adhocentry: 1 }))
    expect(html).toContain('cat__register')
    expect(html).not.toContain('Contact the competition venue')
  })
  it('public comps are unchanged, adhoc or not', async () => {
    const html = await render(makeComp({ ispublic: 1, adhocentry: 0 }))
    expect(html).toContain('cat__register')
    expect(html).not.toContain('Contact the competition venue')
  })
})
