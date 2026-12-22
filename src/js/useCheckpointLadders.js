import { ref, onUnmounted } from 'vue'
import * as ladder from '@helpers/ladder.js'
import { createLadderSync } from '@helpers/ladderSync.js'
import { myCheckpointFor } from '@helpers/checkpoints.js'
import { stageRefusal, refusalMessageKey, refusalMessageParams } from '@helpers/compStages.js'

/**
 * The climber's zone tries ladders on one competition page.
 *
 * Taps are optimistic: the ladder changes at once, writes are coalesced per
 * route (helpers/ladderSync.js) and the server response is adopted when it
 * arrives. If a write fails the taps stay on screen marked 'Not saved' with
 * Retry (re-sends the whole state); only final refusals (locked, not ongoing,
 * not a participant) go back to the server's state and lock the ladders.
 * A write refused for a stage reason (422 stage_locked / not_in_stage) is final
 * for that route only: it says why, goes back to the server's state, drops what
 * was queued on top of the refused state, offers no Retry, and leaves the other
 * routes alone (the stage is not the whole competition).
 *
 * The Top goes through the ordinary tick path (tries = attempts) after the
 * zone stamps are saved; undoing it deletes that tick, then writes the
 * previous state with replace.
 *
 * Corrections (edit a reached rung's count, remove a mark, undo) can lower
 * what is stored, so they are full-state writes with replace. When one also
 * moves the top (removes it, brings it back, changes its tries) the top tick
 * is deleted or saved again to match.
 *
 *   comp         () => the current competition object (my_checkpoints, my_checkpoint_tries,
 *                userticks — read-only; the caller owns where this comes from)
 *   compId       () => competition id
 *   t            vue-i18n t
 *   saveTop      (problemid, tries, bonus) => Promise   records the top tick; bonus is
 *                rung 1's reached count, or tries when the route has no rung 1
 *   deleteTop    (problemid) => Promise          removes the top tick
 *   zonesFor     (prob) => number of zones       default: the problem's checkpoints
 *   saveCheckpoint / deleteCheckpoint (payload) => Promise   required; the caller's own
 *                mutation (there is no default dispatch any more — see the call sites)
 *   bonusAffectsTop  true when the top tick stores the bonus (rung 1) count, so
 *                correcting that count while topped saves the tick again
 *   legacyZoneTries  (tick) => { rung: count }  zone counts a pre-ladder top tick carries;
 *                default: rung 1 from tries_bonus when bonusAffectsTop, else none
 *   onStageRefusal  (refusal) => void   called once per write refused for a stage
 *                reason ({reason, stageId, problemId}, see helpers/compStages.js);
 *                the caller tells the climber and re-reads the competition
 */
export function useCheckpointLadders({
  comp,
  compId,
  t,
  saveTop,
  deleteTop,
  delay = 500,
  zonesFor = (prob) => prob?.pivot?.checkpoints?.length ?? 0,
  saveCheckpoint,
  deleteCheckpoint,
  bonusAffectsTop = false,
  legacyZoneTries = null,
  onStageRefusal = () => {},
}) {
  const local = ref({}) // problemid -> ladder state for this session (holds the undo stack)
  const errors = ref({}) // problemid -> inline message
  const topBusy = ref({}) // problemid -> a top/untop is in progress
  const lockedReason = ref(null)
  const version = ref(0) // bumped whenever the writer's busy state may have changed
  const failed = {} // problemid -> { kind: 'write' | 'top', state }
  const lastReach = {} // problemid -> time of the ✓ that just turned the button into ✓ Top
  const retopTimers = {} // problemid -> { timer, run }: a corrected top waiting to be saved again
  // A Top straight after a ✓ on the same route is the second tap of a double
  // tap on ✓ (the button became ✓ Top under the finger): ignore it.
  const isDoubleTap = (pid) => lastReach[pid] != null && Date.now() - lastReach[pid] < ladder.DOUBLE_TAP_MS

  const isTicked = (pid) => comp()?.userticks?.[pid] != null
  const triesFor = (pid) => {
    const all = comp()?.my_checkpoint_tries
    if (all == null || Array.isArray(all)) return null
    return all[pid] ?? null
  }

  const tickZones = legacyZoneTries ?? (bonusAffectsTop ? (tick) => ({ 1: tick.tries_bonus }) : () => ({}))
  // The bonus count stored on the top tick, when it is a usable one.
  const tickBonus = (pid) => {
    if (!bonusAffectsTop) return null
    const tick = comp()?.userticks?.[pid]
    const bonus = parseInt(tick?.tries_bonus)
    const tries = parseInt(tick?.tries)
    return bonus >= 1 && !(bonus > tries) ? bonus : null
  }

  // A Top saved before the ladders has no checkpoint row; its zone counts are
  // on the tick only. Left unknown, a correction would stamp over them. Filled
  // in only when every rung then reads in climbing order within the top's tries.
  const withTickZones = (state, tick) => {
    if (!state.topped || tick == null) return state
    const fromTick = tickZones(tick) ?? {}
    const reached = { ...state.reached }
    let filled = false
    for (let r = 1; r <= state.zones; r++) {
      const c = parseInt(fromTick[r])
      if (reached[r] == null && c >= 1) {
        reached[r] = c
        filled = true
      }
    }
    if (!filled) return state
    let floor = 1
    for (let r = 1; r <= state.zones; r++) {
      if (reached[r] == null) continue
      if (reached[r] < floor) return state
      floor = reached[r]
    }
    if (state.topTries != null && floor > state.topTries) return state
    return { ...state, reached }
  }

  const serverState = (prob) => {
    const topTick = comp()?.userticks?.[prob.id] ?? null
    const state = ladder.fromServer({
      zones: zonesFor(prob),
      checkpoint: myCheckpointFor(comp()?.my_checkpoints, prob.id),
      tries: triesFor(prob.id),
      topTick,
    })
    return withTickZones(state, topTick)
  }

  /** The ladder to show for a problem. A local state whose Top disagrees with
   * the tick list (e.g. the ascent was swiped away) gives way to the server's. */
  const stateFor = (prob) => {
    const mine = local.value[prob.id]
    if (mine && (mine.topped === isTicked(prob.id) || topBusy.value[prob.id])) return mine
    return serverState(prob)
  }

  const setLocal = (pid, state) => {
    local.value = { ...local.value, [pid]: state }
  }
  const setError = (pid, msg) => {
    const next = { ...errors.value }
    if (msg) next[pid] = msg
    else delete next[pid]
    errors.value = next
  }
  const setTopBusy = (pid, on) => {
    topBusy.value = { ...topBusy.value, [pid]: on }
  }

  const messageFor = (err) => {
    const status = err?.response?.status
    if (status == 400) {
      return /not ongoing/.test(err?.response?.data?.message ?? '') ? t('comps.checkpoint_not_ongoing') : t('comps.checkpoint_locked')
    }
    if (status == 403) return t('comps.checkpoint_not_participant')
    if (status == 422) return t('comps.checkpoint_invalid')
    return t('ladder.not_saved')
  }
  // Locked / not ongoing / not a participant will not get better by retrying.
  const isFinal = (err) => [400, 403].includes(err?.response?.status)

  // Refused for a stage reason: final for this route. The taps (and whatever
  // was queued on top of them) are forgotten, so the ladder shows the server's
  // state and the next tap builds on it; nothing is kept for Retry.
  // lockedReason stays as it is: the other stages' routes still take writes.
  const refuse = (pid, refusal) => {
    sync.block(pid)
    if (retopTimers[pid]) {
      cancelRetop(pid)
      setTopBusy(pid, false)
    }
    delete failed[pid]
    const rest = { ...local.value }
    delete rest[pid]
    local.value = rest
    version.value++
    setError(pid, t(refusalMessageKey(refusal, { stages: comp()?.stages }), refusalMessageParams(refusal)))
    onStageRefusal(refusal)
  }

  const probById = {}
  const rememberProb = (prob) => {
    probById[prob.id] = prob
  }

  const sync = createLadderSync({
    delay,
    save: (pid, write, replace) => saveCheckpoint({ compid: compId(), problemid: pid, ...write, replace }),
    restoreLegacy: async (pid, checkpoint) => {
      await deleteCheckpoint({ compid: compId(), problemid: pid })
      if (checkpoint > 0) return saveCheckpoint({ compid: compId(), problemid: pid, checkpoint })
      return { ok: true, checkpoint: 0, attempts: 0, zone_tries: {} }
    },
    onSaved: (pid, response, sent) => {
      version.value++
      const mine = local.value[pid]
      // Something newer is on its way: that write's answer will be adopted instead.
      if (sync.hasQueued(pid) || !mine || !ladder.sameData(mine, sent)) return
      setLocal(pid, ladder.adoptServer(mine, response))
    },
    onFailed: (pid, err, sent) => {
      version.value++
      const refusal = stageRefusal(err)
      if (refusal) return refuse(pid, refusal)
      if (sync.hasQueued(pid)) return
      setError(pid, messageFor(err))
      if (isFinal(err)) {
        // Locked / not ongoing / not a participant: retrying cannot help, so
        // show what the server has and lock the ladders.
        const prob = probById[pid]
        if (prob) setLocal(pid, serverState(prob))
        lockedReason.value = messageFor(err)
        return
      }
      // Anything else (offline, 5xx, 422): keep the taps on screen, unsaved,
      // with Retry. The next tap or Retry sends the whole state again.
      failed[pid] = { kind: 'write' }
    },
  })

  const isSaving = (pid) => {
    // eslint-disable-next-line no-unused-expressions
    version.value
    return sync.isBusy(pid) || !!topBusy.value[pid]
  }

  const write = (prob, next, { replace = false } = {}) => {
    setLocal(prob.id, next)
    sync.queue(prob.id, next, { replace })
    version.value++
  }

  const top = async (prob, next, { replace = false } = {}) => {
    const pid = prob.id
    setTopBusy(pid, true)
    setLocal(pid, next)
    sync.queue(pid, next, { replace })
    await sync.flush(pid)
    version.value++
    if (errors.value[pid]) {
      setTopBusy(pid, false)
      return
    }
    try {
      const tries = next.topTries ?? next.attempts
      await saveTop(pid, tries, next.reached[1] ?? tickBonus(pid) ?? tries)
    } catch (err) {
      const refusal = stageRefusal(err)
      if (refusal) return refuse(pid, refusal)
      // The zones are saved; only the top tick is missing. Keep the zones,
      // offer the top again.
      const mine = local.value[pid] ?? next
      setLocal(pid, { ...mine, topped: false, topTries: null, active: ladder.topRung(mine) })
      failed[pid] = { kind: 'top' }
      setError(pid, messageFor(err))
    } finally {
      setTopBusy(pid, false)
    }
  }

  const untop = async (prob, before, prev) => {
    const pid = prob.id
    setTopBusy(pid, true)
    setLocal(pid, prev)
    try {
      await deleteTop(pid)
    } catch (err) {
      const refusal = stageRefusal(err)
      if (refusal) refuse(pid, refusal)
      else {
        setLocal(pid, before)
        setError(pid, messageFor(err))
      }
      setTopBusy(pid, false)
      return
    }
    setTopBusy(pid, false)
    write(prob, prev, { replace: true })
  }

  const cancelRetop = (pid) => {
    if (!retopTimers[pid]) return
    clearTimeout(retopTimers[pid].timer)
    delete retopTimers[pid]
  }
  // The tries of a top were corrected. Saving the tick again replaces the
  // old one, so taps on the stepper are coalesced like any other write and
  // only the last value is sent, one save at a time.
  let retopChain = Promise.resolve()
  const retop = (prob, next) => {
    const pid = prob.id
    cancelRetop(pid)
    setTopBusy(pid, true)
    setLocal(pid, next)
    const run = () => {
      delete retopTimers[pid]
      retopChain = retopChain.then(() => {
        const latest = local.value[pid]
        if (retopTimers[pid]) return undefined // corrected again meanwhile: that save follows
        if (!latest?.topped) return setTopBusy(pid, false)
        return top(prob, latest, { replace: true })
      })
      return retopChain
    }
    retopTimers[pid] = { run, timer: setTimeout(run, delay) }
  }

  /** Store a corrected state (edit, remove, undo): `next` replaces what the server has. */
  const correct = (prob, cur, next) => {
    // A corrected top still waiting to be saved goes out with this one.
    const topUnsaved = !!retopTimers[prob.id]
    cancelRetop(prob.id)
    if (cur.topped && !next.topped) return untop(prob, cur, next)
    if (next.topped && !cur.topped) return top(prob, next, { replace: true })
    const bonusMoved = bonusAffectsTop && next.reached[1] !== cur.reached[1]
    if (next.topped && (topUnsaved || next.topTries !== cur.topTries || bonusMoved)) return retop(prob, next)
    write(prob, next, { replace: true })
  }

  /** Handle one CheckpointLadder event for a problem. */
  const act = (prob, action, arg) => {
    rememberProb(prob)
    const pid = prob.id
    const cur = stateFor(prob)
    if (action !== 'retry') {
      setError(pid, null)
      delete failed[pid]
    }
    // Anything in between (a try, choosing a rung, undo) makes a later Top deliberate.
    if (action !== 'reached' && action !== 'top') delete lastReach[pid]
    switch (action) {
      case 'select':
        setLocal(pid, ladder.selectRung(cur, arg))
        return
      case 'try': {
        const next = ladder.addTry(cur)
        if (next !== cur) write(prob, next)
        return
      }
      case 'reached': {
        const next = ladder.markReached(cur)
        if (next === cur) return
        if (next.topped) {
          if (isDoubleTap(pid)) return
          return top(prob, next)
        }
        // Only a ✓ that made the Top the active rung swaps the button under the finger.
        if (ladder.isTopRung(next, next.active)) lastReach[pid] = Date.now()
        write(prob, next)
        return
      }
      case 'top': {
        const next = ladder.top(cur)
        if (next === cur || isDoubleTap(pid)) return
        return top(prob, next)
      }
      case 'undo': {
        const { state, undone } = ladder.undo(cur)
        if (!undone) return
        return correct(prob, cur, state)
      }
      case 'edit': {
        const next = ladder.setReachedCount(cur, arg?.rung, arg?.count)
        if (next === cur) return
        return correct(prob, cur, next)
      }
      case 'unreach': {
        const next = ladder.unreach(cur, arg)
        if (next === cur) return
        return correct(prob, cur, next)
      }
      case 'retry': {
        const f = failed[pid]
        setError(pid, null)
        delete failed[pid]
        if (!f) return
        if (f.kind === 'top') return top(prob, ladder.top(cur))
        write(prob, cur)
        return
      }
      case 'clear':
        setLocal(pid, ladder.fromServer({ zones: cur.zones }))
        return deleteCheckpoint({ compid: compId(), problemid: pid })
          .then(() => {
            const next = { ...local.value }
            delete next[pid]
            local.value = next
          })
          .catch((err) => {
            const refusal = stageRefusal(err)
            if (refusal) return refuse(pid, refusal)
            setLocal(pid, cur)
            setError(pid, messageFor(err))
          })
      default:
    }
  }

  onUnmounted(() => {
    // Taps made just before leaving the page still count.
    Object.values(retopTimers).forEach(({ timer, run }) => {
      clearTimeout(timer)
      run()
    })
    sync.flushAll()
  })

  return { stateFor, act, errors, isSaving, lockedReason }
}
