// Everything the competition map draws, worked out from data: the gym's map
// settings, its walls and the competition's routes. Kept apart from the
// component so it can be tested without a DOM.

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))

// map_x / map_y arrive as strings ("0.3217") from the backend's decimal columns.
export const isPlaced = (problem) => {
  const x = num(problem?.map_x)
  const y = num(problem?.map_y)
  return x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y)
}

const FALLBACK_COLOURS = {
  red: '#e53e3e', blue: '#3182ce', green: '#38a169', yellow: '#ecc94b', orange: '#ed8936',
  purple: '#805ad5', pink: '#ed64a6', black: '#1a202c', white: '#e2e8f0',
}

// A promoted route can arrive with no colour at all, so never assume one.
export const routeColour = (problem) => {
  if (problem?.colour?.code) return problem.colour.code
  const name = problem?.colour?.name?.toLowerCase()
  return (name && FALLBACK_COLOURS[name]) || '#888888'
}

// Text on a marker: white on dark colours, near-black on light ones (Rec. 601 luma).
export const labelColour = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim())
  if (!m) return '#ffffff'
  const n = parseInt(m[1], 16)
  const luma = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luma > 0.6 ? '#111111' : '#ffffff'
}

const centre = (shape) => {
  const verts = shape || []
  if (verts.length === 0) return { x: 0.5, y: 0.5 }
  const sum = verts.reduce((acc, v) => ({ x: acc.x + v[0], y: acc.y + v[1] }), { x: 0, y: 0 })
  return { x: sum.x / verts.length, y: sum.y / verts.length }
}

const points = (shape) => (shape || []).map((v) => `${v[0]},${v[1]}`).join(' ')

// The view the gym's own map opens on: the stored content bounds as a square
// (10% padding), else the saved default view, else the whole map.
export const initialView = (config) => {
  const cb = config?.content_bounds
  if (cb) {
    const side = cb.w * 1.1
    return {
      viewBox: { x: cb.x + cb.w / 2 - side / 2, y: cb.y + cb.h / 2 - side / 2, w: side, h: side },
      rotation: config?.rotation || 0,
    }
  }
  const dv = config?.default_view
  if (dv) return { viewBox: { x: dv.x, y: dv.y, w: dv.w, h: dv.h }, rotation: dv.rotation || 0 }
  return { viewBox: { x: 0, y: 0, w: 1, h: 1 }, rotation: 0 }
}

/**
 * @param {object} args
 * @param {object} [args.config]   gym.gym_map_config
 * @param {Array}  [args.walls]    the gym's walls (shape_data = polygon)
 * @param {Array}  [args.problems] the competition's routes, in the order to number them
 * @param {Array}  [args.tickedIds] ids of routes the climber has ticked in this comp
 */
export function buildCompMapModel({ config, walls = [], problems = [], tickedIds = [] } = {}) {
  const ticked = new Set((tickedIds || []).map(String))
  const layers = (config?.layers || [])
    .filter((l) => l.visible !== false && l.shapes?.length > 0)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((l) => ({
      id: l.id,
      colour: l.color,
      opacity: l.opacity ?? 1,
      shapes: l.shapes.map(points),
    }))
  const mappedWalls = (walls || [])
    .filter((w) => w.shape_data && w.shape_data.length > 0)
    .map((w) => {
      const c = centre(w.shape_data)
      return { id: w.id, label: w.wallchar || w.walldesc || '', points: points(w.shape_data), cx: c.x, cy: c.y }
    })
  const markers = []
  const unplaced = []
  for (const p of problems || []) {
    if (!isPlaced(p)) { unplaced.push(p); continue }
    const colour = routeColour(p)
    markers.push({
      id: p.id,
      cx: Number(p.map_x),
      cy: Number(p.map_y),
      colour,
      textColour: labelColour(colour),
      label: String(p.pivot?.num ?? ''),
      ticked: ticked.has(String(p.id)),
    })
  }
  const view = initialView(config)
  // Open on the competition's own routes, not the gym's general view: that
  // one can leave some of them off-screen.
  const fitted = fitToMarkers(markers, view.rotation)
  return { ...view, viewBox: fitted || view.viewBox, layers, walls: mappedWalls, markers, unplaced }
}

/**
 * A square view box, centred on and padded around every marker, or null when
 * there are none. The box lives in the rotated frame (the svg's viewBox is
 * applied outside the rotation group), so the markers are rotated about the
 * map's centre first.
 */
export function fitToMarkers(markers, rotation = 0) {
  if (!markers?.length) return null
  const a = (rotation * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const m of markers) {
    const dx = m.cx - 0.5
    const dy = m.cy - 0.5
    const x = 0.5 + dx * cos - dy * sin
    const y = 0.5 + dx * sin + dy * cos
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  // 0.04 = a marker's radius plus its ring, so edge routes are not clipped.
  const side = Math.max(maxX - minX, maxY - minY, 0.1) + 0.08
  return { x: (minX + maxX) / 2 - side / 2, y: (minY + maxY) / 2 - side / 2, w: side, h: side }
}
