<template>
  <section class="clb" data-test="casual-leaderboard">
    <h2 class="clb__title">{{ t('casual.leaderboard') }}</h2>

    <div v-if="isError" class="p-banner p-banner--error clb__state" role="alert">
      <span class="material-icons p-banner__icon" aria-hidden="true">error_outline</span>
      <div class="p-banner__content">{{ t('casual.results_failed') }}</div>
      <button type="button" class="p-btn p-btn--ghost p-btn--sm" @click="refetch()">{{ t('global.retry') }}</button>
    </div>

    <div v-else-if="isPending" class="clb__loading" aria-busy="true">
      <span class="sr-only">{{ t('global.loading') }}</span>
      <div v-for="i in 3" :key="i" class="p-skeleton p-skeleton--text"></div>
    </div>

    <p v-else-if="rows.length === 0" class="clb__empty" data-test="casual-leaderboard-empty">{{ t('casual.no_results') }}</p>

    <table v-else class="clb__table">
      <thead>
        <tr>
          <th scope="col" class="clb__rank"><span class="sr-only">{{ t('casual.rank') }}</span></th>
          <th scope="col">{{ t('results.name') }}</th>
          <th scope="col" class="clb__num">{{ byGrade ? t('casual.routes_counted') : t('casual.routes') }}</th>
          <th v-if="byPoints" scope="col" class="clb__num">{{ t('results.points') }}</th>
          <th v-if="byDay" scope="col" class="clb__num">{{ t('casual.best_day') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.climberId" :class="{ 'clb__row--me': row.me }" data-test="casual-leaderboard-row">
          <td class="clb__rank">{{ row.rank }}</td>
          <td class="clb__name">{{ row.name }}</td>
          <td class="clb__num">{{ row.routes }}</td>
          <td v-if="byPoints" class="clb__num">{{ formatPoints(row.points) }}</td>
          <td v-if="byDay" class="clb__num">{{ row.day ? dayjs(row.day).format('D.M.') : '' }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!isPending && !isError" class="clb__note">{{ t('casual.leaderboard_note') }}</p>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import { queries } from '@js/queryKeys.js'
import { useClimberStore } from '@js/stores/climber.store.js'
import { leaderboardRows } from '@helpers/casualComps.js'

const props = defineProps({
  comp: { type: Object, required: true },
})
const { t } = useI18n()
const climberStore = useClimberStore()

// A minute is plenty: people log climbs in the gym, not against a clock.
const { data, isPending, isError, refetch } = useQuery({ ...queries.compResults(() => props.comp.id), refetchInterval: 60 * 1000 })

const byPoints = computed(() => props.comp.tyyppi !== 'elcap')
// Points by grade may count only the best N tops, so the column says how many counted.
const byGrade = computed(() => props.comp.tyyppi === 'grade_points')
const byDay = computed(() => props.comp.tyyppi === 'elcap' && props.comp.elcap_mode === 'day')
const rows = computed(() => leaderboardRows(props.comp, data.value, climberStore.climber?.id))
const formatPoints = (points) => (points == null ? '' : Math.round(points * 10) / 10)
</script>

<style scoped>
.clb { margin-top: 1.5rem; }
.clb__title {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--p-text-muted);
}
.clb__state { align-items: center; }
.clb__loading { display: flex; flex-direction: column; gap: 0.5rem; }
.clb__empty,
.clb__note {
  margin: 0.5rem 0 0;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--p-text-dim);
}
.clb__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}
.clb__table th {
  padding: 0 0.5rem 0.375rem;
  font-size: 0.72rem;
  font-weight: 600;
  text-align: left;
  color: var(--p-text-dim);
}
.clb__table td {
  padding: 0.55rem 0.5rem;
  border-top: 1px solid var(--p-border-light);
  color: var(--p-text-secondary);
}
.clb__rank { width: 2rem; color: var(--p-text-muted); }
.clb__name { color: var(--p-text); font-weight: 600; overflow-wrap: anywhere; }
.clb__table .clb__num { text-align: right; white-space: nowrap; }
/* Your own row, findable without reading every name. */
.clb__row--me td { background: rgba(var(--p-accent-rgb), 0.08); }
.clb__row--me .clb__name { color: var(--p-accent-tint); }
</style>
