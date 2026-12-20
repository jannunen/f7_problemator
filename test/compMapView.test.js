import { describe, it, expect } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import CompMap from '../src/components/comps/CompMap.vue'
import { buildCompMapModel } from '../src/js/helpers/compMap.js'

const html = (props) => renderToString(createSSRApp(CompMap, props))
const model = buildCompMapModel({
  config: { layers: [{ id: 'f', color: '#000000', order: 0, shapes: [[[0, 0], [1, 0], [1, 1]]] }] },
  walls: [{ id: 1, wallchar: 'A', shape_data: [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]] }],
  problems: [
    { id: 11, pivot: { num: '1' }, colour: { code: '#ff0000' }, map_x: '0.2', map_y: '0.2' },
    { id: 12, pivot: { num: '12' }, colour: null, map_x: '0.3', map_y: '0.2' },
    { id: 13, pivot: { num: '3' }, colour: { code: '#00ff00' } }, // not placed
  ],
  tickedIds: [11],
})

describe('CompMap', () => {
  it('draws the layers, the walls with their letters, and one marker per placed route with its comp number', async () => {
    const out = await html({ model })
    expect(out).toContain('data-test="comp-map"')
    expect((out.match(/<polygon/g) || []).length).toBe(2) // one layer shape + one wall
    expect(out).toContain('>A</text>')
    expect((out.match(/class="cm__route/g) || []).length).toBe(2) // route 13 has no position
    expect(out).toContain('>1</text>')
    expect(out).toContain('>12</text>')
  })

  it('shows a green ring on a ticked route only, and a white one on the selected route only', async () => {
    const out = await html({ model, selectedId: 12 })
    const route = (id) => out.split('<g').find((chunk) => chunk.includes(`data-route-id="${id}"`)) || ''
    expect(route(11)).toContain('cm__ticked-ring')
    expect(route(11)).toContain('data-ticked="true"')
    expect(route(11)).not.toContain('cm__selected-ring')
    expect(route(12)).toContain('cm__selected-ring')
    expect(route(12)).not.toContain('cm__ticked-ring')
  })

  it('draws markers with paths, not <circle> (Safari ignores fill on circles)', async () => {
    expect(await html({ model })).not.toContain('<circle')
  })

  it('applies the gym map\'s rotation and opens on its view', async () => {
    const out = await html({ model: { ...model, rotation: 90, viewBox: { x: 0.1, y: 0.2, w: 0.3, h: 0.3 } } })
    expect(out).toContain('rotate(90)')
    expect(out).toContain('viewBox="0.1 0.2 0.3 0.3"')
  })

  it('has no reset button until the view has been moved', async () => {
    expect(await html({ model })).not.toContain('comp-map-reset')
  })
})
