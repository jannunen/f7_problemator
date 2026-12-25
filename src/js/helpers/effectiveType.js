/**
 * Mixed staged competitions score each stage by its own type. The competition
 * payload's stages[] carry `effective_type` (and `scoring_type`, null when
 * inherited) ONLY when the competition is mixed; otherwise they are absent and
 * every decision falls back to comp.tyyppi, so unmixed and unstaged
 * competitions behave exactly as before.
 *
 * Competition-level things (the type badge, list pages) stay on comp.tyyppi.
 */

/** The type a stage is scored as: effective_type ?? scoring_type ?? comp.tyyppi. */
export function effectiveType(comp, stageId) {
  if (comp == null) return null
  if (stageId != null && Array.isArray(comp.stages)) {
    const stage = comp.stages.find((s) => String(s.id) === String(stageId))
    const type = stage?.effective_type ?? stage?.scoring_type
    if (type != null && type !== '') return type
  }
  return comp.tyyppi ?? null
}

/** The type a route (problem with its pivot) is scored as: its stage's. */
export function routeType(comp, problem) {
  return effectiveType(comp, problem?.pivot?.stage_id)
}

/** Every type in use in the competition (just [tyyppi] unless mixed). */
export function typesInUse(comp) {
  if (comp == null) return []
  const types = new Set()
  if (Array.isArray(comp.stages) && comp.stages.length > 0) {
    for (const s of comp.stages) types.add(effectiveType(comp, s.id))
  }
  if (types.size === 0 && comp.tyyppi != null) types.add(comp.tyyppi)
  types.delete(null)
  return [...types]
}

/** True when any stage (or the competition itself) is scored as one of `wanted`. */
export function usesAnyType(comp, wanted) {
  return typesInUse(comp).some((t) => wanted.includes(t))
}
