import { describe, it, expect } from 'vitest'
import { createSSRApp, h, ref } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createReusableTemplate } from '../src/js/helpers/createReusableTemplate.js'

const render = (setup) => renderToString(createSSRApp({ setup }))

describe('createReusableTemplate', () => {
  it('renders the defined markup wherever it is reused, with each use\'s own props', async () => {
    const [Define, Reuse] = createReusableTemplate()
    const html = await render(() => () => h('div', [
      h(Define, null, { default: ({ name }) => h('b', `hi ${name}`) }),
      h(Reuse, { name: 'a' }),
      h('hr'),
      h(Reuse, { name: 'b' }),
    ]))
    expect(html).toBe('<div><!----><b>hi a</b><hr><b>hi b</b></div>')
  })

  it('reads the defining component\'s own state, so reuse never copies logic', async () => {
    const [Define, Reuse] = createReusableTemplate()
    const count = ref(3)
    const html = await render(() => () => h('div', [
      h(Define, null, { default: () => h('i', `count ${count.value}`) }),
      h(Reuse), h(Reuse),
    ]))
    expect(html).toContain('<i>count 3</i><i>count 3</i>')
  })

  it('says so plainly if Reuse renders before Define', async () => {
    const [, Reuse] = createReusableTemplate()
    await expect(render(() => () => h(Reuse))).rejects.toThrow(/Define component must render before Reuse/)
  })
})
