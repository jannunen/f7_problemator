<template>
  <section class="mcc" data-test="my-casual-comps">
    <div class="mcc__head">
      <h2 class="mcc__title">{{ t('casual.section_title') }}</h2>
      <a v-if="canCreate" href="/competitions/casual/new" class="p-btn p-btn--sm mcc__create" data-test="casual-create-link">
        <i class="material-icons" aria-hidden="true">add</i>{{ t('casual.create') }}
      </a>
    </div>
    <p v-if="nextCreateAt" class="mcc__note" data-test="casual-next-create">
      {{ t('casual.next_create_at', { date: toLocalTime(nextCreateAt, 'DD.MM.YYYY') }) }}
    </p>

    <div v-if="isError" class="p-banner p-banner--error mcc__state" role="alert">
      <span class="material-icons p-banner__icon" aria-hidden="true">error_outline</span>
      <div class="p-banner__content">{{ t('casual.list_failed') }}</div>
      <button type="button" class="p-btn p-btn--ghost p-btn--sm" @click="refetch()">{{ t('global.retry') }}</button>
    </div>

    <div v-else-if="isPending" class="p-skeleton p-skeleton--card" aria-busy="true"><span class="sr-only">{{ t('global.loading') }}</span></div>

    <p v-else-if="comps.length === 0" class="mcc__note" data-test="casual-none">{{ t('casual.none_yet') }}</p>

    <ul v-else class="mcc__list">
      <li v-for="comp in comps" :key="comp.id">
        <a :href="'/competitions/' + comp.id" class="mcc__item" :class="'mcc__item--' + statusOf(comp)" data-test="casual-item">
          <span class="mcc__body">
            <span class="mcc__name">{{ comp.name }}</span>
            <span class="mcc__fact mcc__fact--strong">{{ statusText(comp) }}</span>
            <span v-if="comp.gyms?.length" class="mcc__fact">
              <i class="material-icons" aria-hidden="true">place</i>{{ comp.gyms.map((g) => g.name).join(', ') }}
            </span>
            <span class="mcc__tags">
              <span class="mcc__tag" :class="'mcc__tag--' + casualRelation(comp)">{{ t('casual.relation_' + casualRelation(comp)) }}</span>
              <span class="mcc__tag">{{ t('casual.participants', { n: comp.participant_count }, comp.participant_count) }}</span>
              <span v-if="comp.join_mode === 'invite'" class="mcc__tag"><i class="material-icons" aria-hidden="true">lock</i>{{ t('casual.invite_only_short') }}</span>
            </span>
          </span>
          <span class="material-icons mcc__chevron" aria-hidden="true">chevron_right</span>
        </a>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'
import { toLocalTime } from '@js/helpers/component.helpers'
import { casualRelation, casualStatus, sortMyCasualComps } from '@helpers/casualComps.js'

const props = defineProps({
  // The page's clock, so a competition that starts or ends while the list is open moves.
  now: { type: Object, required: true },
})
const { t } = useI18n()

const { data, isPending, isError, refetch } = useQuery(queries.casualComps())
const comps = computed(() => sortMyCasualComps(data.value?.comps ?? [], props.now))
// Until the answer arrives, offer nothing: a button that then disappears is worse than one that appears.
const canCreate = computed(() => data.value?.can_create === true)
const nextCreateAt = computed(() => (data.value?.can_create === false ? data.value.next_create_at : null))

const statusOf = (comp) => casualStatus(comp, props.now)
const statusText = (comp) => {
  const status = statusOf(comp)
  if (status === 'running') return t('casual.status_running', { date: toLocalTime(comp.timespan_end) })
  if (status === 'upcoming') return t('casual.status_upcoming', { date: toLocalTime(comp.timespan_start) })
  return t('casual.status_ended', { date: toLocalTime(comp.timespan_end) })
}
</script>

<style scoped>
.mcc { margin-bottom: 1.5rem; }
.mcc__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}
.mcc__title {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--p-text-muted);
}
.mcc__create { flex-shrink: 0; text-decoration: none; }
.mcc__create .material-icons { font-size: 1rem; margin-right: 0.25rem; }
.mcc__note {
  margin: 0 0 0.5rem;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--p-text-dim);
}
.mcc__state { align-items: center; }
.mcc__list {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.mcc__item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.875rem 0.5rem 0.875rem 1rem;
  border: 1px solid var(--p-border-light);
  border-radius: var(--p-radius-lg);
  background: var(--p-bg-card);
  color: inherit;
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
}
.mcc__item:active { background: var(--p-bg-card-hover); }
.mcc__item:focus-visible { outline: 2px solid var(--p-accent); outline-offset: 2px; }
.mcc__item--running { border-color: rgba(59, 178, 115, 0.35); }
.mcc__item--ended { opacity: 0.7; }
.mcc__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}
.mcc__name {
  font-size: 1.0625rem;
  font-weight: 700;
  line-height: 1.25;
  color: var(--p-text);
  overflow-wrap: anywhere;
}
.mcc__fact {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  font-size: 0.8125rem;
  color: var(--p-text-muted);
}
.mcc__fact .material-icons { font-size: 1rem; color: var(--p-text-dim); }
.mcc__fact--strong { font-weight: 600; color: var(--p-text-secondary); font-variant-numeric: tabular-nums; }
.mcc__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin-top: 0.125rem;
}
.mcc__tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.0625rem 0.5rem;
  border: 1px solid var(--p-border-light);
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--p-text-muted);
}
.mcc__tag .material-icons { font-size: 0.8125rem; }
.mcc__tag--joined,
.mcc__tag--created { color: var(--p-success); border-color: rgba(59, 178, 115, 0.35); }
.mcc__tag--invited { color: var(--p-accent-tint); border-color: rgba(var(--p-accent-rgb), 0.35); }
.mcc__chevron { flex-shrink: 0; font-size: 1.375rem; color: var(--p-text-dim); }
@media (hover: hover) {
  .mcc__item:hover { background: var(--p-bg-card-hover); }
}
</style>
