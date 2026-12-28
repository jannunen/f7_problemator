<template>
  <div class="p-card">
    <div class="p-card__title">{{ t('comps.competitions') }}</div>
    <a href="/competitions/upcoming" class="p-nav-item comp-row--active" data-test="active-comps-row">
      <span class="material-icons p-nav-item__icon">emoji_events</span>
      <span class="p-nav-item__label comp-row__label">{{ t('comps.upcoming_competitions') }}</span>
      <span v-if="upcomingCount > 0" class="comp-badge comp-badge--red">{{ upcomingCount }}</span>
    </a>
    <a href="/competitions/upcoming" class="p-nav-item" data-test="casual-comps-row">
      <span class="material-icons p-nav-item__icon">groups</span>
      <span class="p-nav-item__label">{{ t('casual.section_title') }}</span>
      <span v-if="casualCount > 0" class="comp-badge comp-badge--red">{{ casualCount }}</span>
    </a>
    <a href="/competitions/past" class="p-nav-item">
      <span class="material-icons p-nav-item__icon">history</span>
      <span class="p-nav-item__label">{{ t('comps.past_competitions') }}</span>
      <span v-if="pastCount > 0" class="comp-badge comp-badge--blue">{{ pastCount }}</span>
    </a>
  </div>
</template>
<script setup>
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'
import api from '@js/api'
import { casualStatus } from '@helpers/casualComps.js'

const { t } = useI18n()
const { data: comps } = useQuery({
  ...queries.competitions(),
  select: (data) => ({ upcoming: data.upcoming || [], ongoing: data.ongoing || [], past: data.past || [] }),
})
const upcomingCount = computed(() => comps.value?.upcoming.length || 0)
const pastCount = computed(() => comps.value?.past.length || 0)
// Friends' competitions still to come or on now: they never show in the counts above.
const { data: casual } = useQuery(queries.casualComps())
const casualCount = computed(() => (casual.value?.comps ?? []).filter((c) => casualStatus(c) !== 'ended').length)
</script>
<style scoped>
.comp-badge {
  font-size: 0.7rem;
  font-weight: 700;
  min-width: 20px;
  height: 20px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
}
.comp-badge--red {
  background: rgba(239, 68, 68, 0.2);
  color: var(--p-danger-tint);
}
.comp-badge--blue {
  background: rgba(56, 189, 248, 0.15);
  color: var(--p-accent-tint);
}
.comp-row--active {
  margin: 0.25rem 0 0.5rem;
  padding: 0.875rem 1rem;
  background: var(--p-bg-deep, #0c1220);
  border: 1px solid var(--p-border-accent, rgba(56, 189, 248, 0.15));
  border-left: 3px solid var(--p-accent, #38bdf8);
  box-shadow: inset 0 1px 6px rgba(0, 0, 0, 0.35);
  color: var(--p-text, #fff);
}
.comp-row--active:hover {
  background: var(--p-bg-deep, #0c1220);
  border-color: var(--p-accent, #38bdf8);
}
.comp-row--active .p-nav-item__icon {
  color: var(--p-accent, #38bdf8);
}
.comp-row__label {
  font-weight: 600;
}
</style>