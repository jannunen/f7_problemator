import { describe, it, expect } from 'vitest'
import { buildCompMapModel, isPlaced, routeColour, labelColour, initialView, fitToMarkers } from '../src/js/helpers/compMap.js'

const route = (id, extra = {}) => ({ id, pivot: { num: String(id) }, colour: { code: '#ff0000' }, ...extra })

describe('isPlaced', () => {
  it('needs both coordinates, accepting the strings the backend sends', () => {
    expect(isPlaced({ map_x: '0.3217', map_y: '0.1433' })).toBe(true)
    expect(isPlaced({ map_x: 0, map_y: 0 })).toBe(true) // a corner is still a position
    expect(isPlaced({ map_x: '0.3', map_y: null })).toBe(false)
    expect(isPlaced({ map_x: null, map_y: null })).toBe(false)
    expect(isPlaced({})).toBe(false)
    expect(isPlaced({ map_x: '', map_y: '' })).toBe(false)
  })
})

describe('routeColour / labelColour', () => {
  it('uses the colour code, falls back to a name, then grey; never throws on a route with no colour', () => {
    expect(routeColour({ colour: { code: '#123456' } })).toBe('#123456')
    expect(routeColour({ colour: { name: 'Red' } })).toBe('#e53e3e')
    expect(routeColour({ colour: null })).toBe('#888888')
    expect(routeColour({})).toBe('#888888')
  })
  it('picks readable text for light and dark markers', () => {
    expect(labelColour('#ffffff')).toBe('#111111')
    expect(labelColour('#ecc94b')).toBe('#111111')
    expect(labelColour('#1a202c')).toBe('#ffffff')
    expect(labelColour('nonsense')).toBe('#ffffff')
  })
})

describe('initialView', () => {
  it('opens on the content bounds as a padded square, like the gym map', () => {
    const { viewBox } = initialView({ content_bounds: { x: 0.2, y: 0.1, w: 0.4, h: 0.8 }, rotation: 90 })
    expect(viewBox.w).toBeCloseTo(0.44)
    expect(viewBox.h).toBeCloseTo(0.44)
    expect(viewBox.x + viewBox.w / 2).toBeCloseTo(0.4) // centred on the bounds
    expect(viewBox.y + viewBox.h / 2).toBeCloseTo(0.5)
    expect(initialView({ content_bounds: { x: 0, y: 0, w: 1, h: 1 }, rotation: 90 }).rotation).toBe(90)
  })
  it('falls back to the saved default view, then to the whole map', () => {
    expect(initialView({ default_view: { x: 0.35, y: 0.28, w: 0.3, h: 0.3, rotation: 90 } })).toEqual({ viewBox: { x: 0.35, y: 0.28, w: 0.3, h: 0.3 }, rotation: 90 })
    expect(initialView(null)).toEqual({ viewBox: { x: 0, y: 0, w: 1, h: 1 }, rotation: 0 })
  })
})

describe('buildCompMapModel', () => {
  const config = {
    layers: [
      { id: 'top', color: '#999', order: 5, shapes: [[[0, 0], [1, 0], [1, 1]]] },
      { id: 'hidden', color: '#000', order: 1, visible: false, shapes: [[[0, 0], [1, 1], [0, 1]]] },
      { id: 'empty', color: '#000', order: 2, shapes: [] },
      { id: 'bottom', color: '#555', order: 0, opacity: 0.5, shapes: [[[0, 0], [0.5, 0], [0.5, 0.5]], [[0.6, 0.6], [0.7, 0.6], [0.7, 0.7]]] },
    ],
  }
  const walls = [
    { id: 1, wallchar: 'A', walldesc: 'Cave', shape_data: [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]] },
    { id: 2, wallchar: 'B', shape_data: [] },
    { id: 3, walldesc: 'Slab', shape_data: [[0.5, 0.5], [0.7, 0.5], [0.6, 0.7]] },
  ]

  it('draws visible, non-empty layers bottom-up, with every shape as a points string', () => {
    const m = buildCompMapModel({ config })
    expect(m.layers.map((l) => l.id)).toEqual(['bottom', 'top'])
    expect(m.layers[0].opacity).toBe(0.5)
    expect(m.layers[0].shapes).toEqual(['0,0 0.5,0 0.5,0.5', '0.6,0.6 0.7,0.6 0.7,0.7'])
    expect(m.layers[1].opacity).toBe(1)
  })

  it('draws only walls that have a shape, labelled by letter then description, with their centre', () => {
    const m = buildCompMapModel({ walls })
    expect(m.walls.map((w) => [w.id, w.label])).toEqual([[1, 'A'], [3, 'Slab']])
    expect(m.walls[0]).toMatchObject({ cx: 0.1, cy: 0.1, points: '0,0 0.2,0 0.2,0.2 0,0.2' })
  })

  it('puts placed routes on the map with their comp number, and lists the rest as unplaced', () => {
    const problems = [
      route(1, { map_x: '0.32', map_y: '0.14' }),
      route(2),
      route(3, { map_x: '0.5', map_y: '0.6', colour: null }),
    ]
    const m = buildCompMapModel({ problems })
    expect(m.markers.map((x) => [x.id, x.label, x.cx, x.cy])).toEqual([[1, '1', 0.32, 0.14], [3, '3', 0.5, 0.6]])
    expect(m.markers[1].colour).toBe('#888888') // no colour: grey, not a crash
    expect(m.unplaced.map((p) => p.id)).toEqual([2])
  })

  it('marks the routes the climber has ticked, matching ids as numbers or strings', () => {
    const problems = [route(1, { map_x: 0.1, map_y: 0.1 }), route(2, { map_x: 0.2, map_y: 0.2 })]
    const m = buildCompMapModel({ problems, tickedIds: [2, '7'] })
    expect(m.markers.map((x) => x.ticked)).toEqual([false, true])
  })

  it('copes with no data at all', () => {
    const m = buildCompMapModel()
    expect(m).toMatchObject({ layers: [], walls: [], markers: [], unplaced: [], viewBox: { x: 0, y: 0, w: 1, h: 1 } })
  })
})

describe('opening view', () => {
  const at = (id, x, y) => route(id, { map_x: x, map_y: y })
  it('frames every placed route, whatever the gym\'s own view says', () => {
    const config = { default_view: { x: 0.4, y: 0.4, w: 0.1, h: 0.1 } }
    const m = buildCompMapModel({ config, problems: [at(1, 0.2, 0.1), at(2, 0.7, 0.8)] })
    const { x, y, w, h } = m.viewBox
    for (const [px, py] of [[0.2, 0.1], [0.7, 0.8]]) {
      expect(px).toBeGreaterThan(x); expect(px).toBeLessThan(x + w)
      expect(py).toBeGreaterThan(y); expect(py).toBeLessThan(y + h)
    }
  })
  it('keeps the gym view when nothing is placed', () => {
    const config = { default_view: { x: 0.35, y: 0.28, w: 0.3, h: 0.3 } }
    expect(buildCompMapModel({ config, problems: [route(1)] }).viewBox).toEqual({ x: 0.35, y: 0.28, w: 0.3, h: 0.3 })
  })
  it('allows for the map\'s rotation', () => {
    // a quarter turn about the centre sends (0.9, 0.5) to (0.5, 0.9)
    const v = fitToMarkers([{ cx: 0.9, cy: 0.5 }], 90)
    expect(v.x + v.w / 2).toBeCloseTo(0.5)
    expect(v.y + v.h / 2).toBeCloseTo(0.9)
  })
  it('never collapses to a point for a single route', () => {
    expect(fitToMarkers([{ cx: 0.3, cy: 0.3 }]).w).toBeGreaterThanOrEqual(0.18)
  })
})
