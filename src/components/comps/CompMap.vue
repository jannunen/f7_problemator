<template>
  <div
    ref="containerRef"
    class="cm"
    :class="{ 'cm--panning': isPanning }"
    data-test="comp-map"
    @wheel.prevent="onWheel"
    @mousedown="onMouseDown"
    @mousemove="onMouseMove"
    @mouseup="endGesture"
    @mouseleave="endGesture"
    @touchstart="onTouchStart"
    @touchmove.prevent="onTouchMove"
    @touchend="onTouchEnd"
    @contextmenu.prevent
  >
    <svg ref="svgRef" class="cm__svg" :viewBox="viewBoxString" preserveAspectRatio="xMidYMid meet">
      <g :transform="rotationTransform">
        <g v-for="layer in model.layers" :key="'layer-' + layer.id" :opacity="layer.opacity">
          <polygon v-for="(pts, si) in layer.shapes" :key="si" :points="pts" :fill="layer.colour" stroke="none" />
        </g>

        <g v-for="wall in model.walls" :key="'wall-' + wall.id">
          <polygon class="cm__wall" :points="wall.points" stroke-width="0.003" stroke-linejoin="round" />
          <text
            class="cm__wall-label"
            :x="wall.cx" :y="wall.cy"
            font-size="0.018"
            text-anchor="middle"
            dominant-baseline="central"
          >{{ wall.label }}</text>
        </g>

        <!-- Drawn as arc paths, never as circle elements: Safari ignores their fill (see circlePath). -->
        <g
          v-for="m in model.markers"
          :key="'route-' + m.id"
          class="cm__route"
          :class="{ 'cm__route--ticked': m.ticked, 'cm__route--selected': m.id === selectedId }"
          :data-route-id="m.id"
          :data-ticked="m.ticked ? 'true' : 'false'"
        >
          <path v-if="m.id === selectedId" class="cm__selected-ring" :d="circlePath(m.cx, m.cy, 0.0185)" fill="none" stroke="#fff" stroke-width="0.0035" />
          <path v-if="m.ticked" class="cm__ticked-ring" :d="circlePath(m.cx, m.cy, 0.0145)" fill="none" stroke="#22c55e" stroke-width="0.0035" />
          <path class="cm__dot" :d="circlePath(m.cx, m.cy, 0.0115)" :fill="m.colour" stroke="#ffffff" stroke-width="0.0025" style="pointer-events: none;" />
          <text
            :x="m.cx" :y="m.cy"
            font-size="0.0092"
            :fill="m.textColour"
            text-anchor="middle"
            dominant-baseline="central"
            style="pointer-events: none; user-select: none; font-weight: 700;"
          >{{ m.label }}</text>
          <!-- A bigger invisible target than the dot: it has to be hit by a thumb. -->
          <path class="cm__hit" :d="circlePath(m.cx, m.cy, 0.0135)" fill="transparent" @click.stop="onTap(m.id)" />
        </g>
      </g>
    </svg>
    <button v-if="isZoomed" type="button" class="cm__reset" data-test="comp-map-reset" :aria-label="resetLabel" :title="resetLabel" @click="resetView">
      <i class="material-icons" aria-hidden="true">center_focus_strong</i>
    </button>
  </div>
</template>
<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  // buildCompMapModel(...) from @helpers/compMap.js
  model: { type: Object, required: true },
  selectedId: { type: [Number, String], default: null },
  resetLabel: { type: String, default: 'Reset view' },
})
const emit = defineEmits(['select'])

const svgRef = ref(null)
const containerRef = ref(null)

const circlePath = (cx, cy, r) => `M${cx - r},${cy}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 -${r * 2},0Z`

const initialBox = () => ({ ...props.model.viewBox })
const viewBox = ref(initialBox())
// The data can arrive after the first render (the gym's map settings load
// asynchronously), so start over on the real view once it does.
watch(() => props.model.viewBox, () => { viewBox.value = initialBox() })

const viewBoxString = computed(() => `${viewBox.value.x} ${viewBox.value.y} ${viewBox.value.w} ${viewBox.value.h}`)
const rotationTransform = computed(() => `translate(0.5, 0.5) rotate(${props.model.rotation || 0}) translate(-0.5, -0.5)`)
const isZoomed = computed(() => Math.abs(viewBox.value.w - props.model.viewBox.w) > 0.0005 || Math.abs(viewBox.value.x - props.model.viewBox.x) > 0.0005 || Math.abs(viewBox.value.y - props.model.viewBox.y) > 0.0005)
const resetView = () => { viewBox.value = initialBox() }

const MIN_W = 0.05
const MAX_W = 1.5
const clamp = (v) => Math.max(MIN_W, Math.min(MAX_W, v))

const screenToSVG = (clientX, clientY) => {
  const svg = svgRef.value
  if (!svg || !svg.createSVGPoint) return [0, 0]
  const ctm = svg.getScreenCTM()
  if (!ctm) return [0, 0]
  const pt = svg.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const p = pt.matrixTransform(ctm.inverse())
  return [p.x, p.y]
}

const zoomAround = (sx, sy, factor) => {
  const vb = viewBox.value
  const w = clamp(vb.w * factor)
  const h = clamp(vb.h * factor)
  viewBox.value = { x: sx - (sx - vb.x) * (w / vb.w), y: sy - (sy - vb.y) * (h / vb.h), w, h }
}

const onWheel = (e) => {
  const [sx, sy] = screenToSVG(e.clientX, e.clientY)
  zoomAround(sx, sy, e.deltaY > 0 ? 1.08 : 0.92)
}

// ---- pan / pinch -----------------------------------------------------------
// A finger that barely moves is a tap, not a pan: the marker's click handler
// checks `moved` so a drag that happens to end on a route never selects it.
const TAP_SLOP = 6
const isPanning = ref(false)
let start = null
let startBox = null
let moved = false
let pinchDist = null

const beginPan = (x, y) => {
  isPanning.value = true
  start = { x, y }
  startBox = { ...viewBox.value }
  moved = false
}
const panTo = (x, y) => {
  if (!start) return
  if (Math.hypot(x - start.x, y - start.y) > TAP_SLOP) moved = true
  if (!moved) return
  const svg = svgRef.value
  const ctm = svg?.getScreenCTM?.()
  if (!ctm) return
  viewBox.value = {
    x: startBox.x - (x - start.x) / ctm.a,
    y: startBox.y - (y - start.y) / ctm.d,
    w: startBox.w,
    h: startBox.h,
  }
}
const endGesture = () => {
  isPanning.value = false
  start = null
  pinchDist = null
}

const onMouseDown = (e) => { if (e.button === 0) beginPan(e.clientX, e.clientY) }
const onMouseMove = (e) => { if (isPanning.value) panTo(e.clientX, e.clientY) }

const onTouchStart = (e) => {
  const t = e.touches
  if (t.length === 1) { beginPan(t[0].clientX, t[0].clientY); pinchDist = null } else if (t.length === 2) {
    isPanning.value = false
    start = null
    moved = true // two fingers is never a tap
    pinchDist = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  }
}
const onTouchMove = (e) => {
  const t = e.touches
  if (t.length === 1 && isPanning.value) {
    panTo(t[0].clientX, t[0].clientY)
  } else if (t.length === 2 && pinchDist) {
    const dist = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const [sx, sy] = screenToSVG((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2)
    zoomAround(sx, sy, pinchDist / dist) // fingers apart = smaller view box = zoom in
    pinchDist = dist
  }
}
const onTouchEnd = (e) => {
  if (e.touches.length === 0) endGesture()
  else if (e.touches.length === 1) beginPan(e.touches[0].clientX, e.touches[0].clientY)
}

const onTap = (id) => {
  if (moved) return
  emit('select', id)
}
</script>
<style>
/* Not scoped, and kept under .cm: the dark-theme class lives on <html>. */
.cm {
  position: relative;
  width: 100%;
  height: 52vh;
  min-height: 300px;
  max-height: 560px;
  touch-action: none;
  cursor: grab;
  border-radius: 12px;
  overflow: hidden;
  background: #f1f5f9;
  user-select: none;
}
.cm--panning { cursor: grabbing; }
.cm__svg { width: 100%; height: 100%; display: block; }
.cm__wall { fill: rgba(100, 116, 139, 0.15); stroke: #64748b; }
.cm__wall-label { fill: #1e293b; pointer-events: none; user-select: none; font-weight: 600; }
.cm__hit { cursor: pointer; }
.cm__reset {
  position: absolute;
  top: 8px;
  left: 8px;
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
}
.theme-dark .cm { background: #0f172a; }
.theme-dark .cm__wall { fill: rgba(148, 163, 184, 0.2); stroke: #94a3b8; }
.theme-dark .cm__wall-label { fill: #e2e8f0; }
</style>
