/* eslint-disable vue/one-component-per-file -- the pair of components is the whole point of this helper */
import { defineComponent, shallowRef } from 'vue'

/**
 * Define a piece of template once and render it in several places, with full
 * access to the defining component's scope (same idea as VueUse's helper of
 * the same name, which this project doesn't depend on).
 *
 *   const [DefineRow, ReuseRow] = createReusableTemplate()
 *   <DefineRow v-slot="{ prob }"> ...markup using prob and script state... </DefineRow>
 *   <ReuseRow :prob="a" /> ... <ReuseRow :prob="b" />
 *
 * DefineRow must render before any ReuseRow.
 */
export function createReusableTemplate() {
  const render = shallowRef(null)
  const Define = defineComponent({
    name: 'ReusableTemplateDefine',
    setup(_, { slots }) {
      return () => {
        render.value = slots.default
        return null
      }
    },
  })
  const Reuse = defineComponent({
    name: 'ReusableTemplateReuse',
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => {
        if (!render.value) throw new Error('createReusableTemplate: the Define component must render before Reuse')
        const nodes = render.value({ ...attrs, $slots: slots })
        return nodes.length === 1 ? nodes[0] : nodes
      }
    },
  })
  return [Define, Reuse]
}
