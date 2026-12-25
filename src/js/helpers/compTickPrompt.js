import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { isCompRunning } from './compWindow.js'
import { isRegisteredFor } from './compToday.js'
dayjs.extend(utc)

const KEY = 'compTick.asked'

/**
 * Registered comps (ongoing + upcoming lists, deduped by id) whose tick
 * window contains `when`. `when` is the tick's own time: a back-dated tick is
 * matched against the comp that was running THEN. Bounds are UTC, so the
 * instant is compared in UTC like every other window check.
 */
export function compsRunningAt(data, climberId, when = dayjs()) {
  const at = dayjs(when)
  const instant = at.isValid() ? at.utc() : dayjs().utc()
  const seen = new Set()
  const out = []
  for (const comp of [...(data?.ongoing || []), ...(data?.upcoming || [])]) {
    if (!comp || seen.has(comp.id)) continue
    seen.add(comp.id)
    if (isRegisteredFor(comp, climberId) && isCompRunning(comp, instant)) out.push(comp)
  }
  return out
}

const defaultStorage = () => (typeof localStorage !== 'undefined' ? localStorage : null)
const marker = (comp, now) => `${comp.id}:${now.format('YYYY-MM-DD')}`
const readList = (storage) => {
  try { return JSON.parse(storage?.getItem(KEY) || '[]') || [] } catch { return [] }
}

/**
 * Ask whether to open a running comp the climber is registered for. Once per
 * comp per day (own marker, separate from the app-start prompt), never for
 * the comp whose page is already open. One comp: confirm dialog; several: an
 * actions sheet. Never throws.
 */
export function promptForRunningComps({ comps, t, f7, navigate, currentPath = '', storage = defaultStorage(), now = dayjs() }) {
  try {
    const asked = readList(storage)
    const fresh = (comps || []).filter((c) => {
      if (asked.includes(marker(c, now))) return false
      const page = `/competitions/${c.id}`
      return !(currentPath === page || currentPath.startsWith(`${page}/`) || currentPath.startsWith(`${page}?`))
    })
    if (!fresh.length) return
    if (storage) {
      const today = now.format('YYYY-MM-DD')
      const kept = asked.filter((m) => m.endsWith(`:${today}`))
      storage.setItem(KEY, JSON.stringify([...kept, ...fresh.map((c) => marker(c, now))]))
    }
    const go = (c) => navigate(`/competitions/${c.id}`)
    if (fresh.length === 1) {
      const [c] = fresh
      f7.dialog.confirm(t('comps.tick_prompt_text', { name: c.name }), t('comps.tick_prompt_title'), () => go(c))
      return
    }
    f7.actions.create({
      buttons: [
        [
          { text: t('comps.tick_prompt_pick'), label: true },
          ...fresh.map((c) => ({ text: c.name, onClick: () => go(c) })),
        ],
        [{ text: t('comps.tick_prompt_not_now'), color: 'red' }],
      ],
    }).open()
  } catch (e) {
    console.warn('comp tick prompt failed', e)
  }
}

let translator = (k) => k
/** app.js hands over vue-i18n's t once the instance exists. */
export const setPromptTranslator = (t) => { translator = t }
export const promptTranslator = (...a) => translator(...a)
