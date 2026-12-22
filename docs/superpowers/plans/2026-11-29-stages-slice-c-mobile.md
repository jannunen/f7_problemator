# Stage-Aware Entry, Slice C (Mobile) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the app, a competition with stages shows its results per stage and overall; a climber enters points only on the routes of a stage they are in and that is open, and is told plainly when a stage is closed or they are not in it; judges score one stage at a time; a write the server refuses for a stage reason is explained once and never offered for retry. A competition without stages, and the app against an older backend, behave exactly as today.

**Architecture:** All stage logic lives in two pure helper modules (`compStages.js` for stages, routes, entrants and refusals; `stagedResults.js` for the results envelope) and one small composable (`useCompStage.js`) that holds the chosen stage. Components only wire them in: a shared chip row (`StageChips.vue`), one new results component (`StagedResults.vue`), and guarded additions to the entry and judging components. Everything switches on from the data: a stage list with two or more stages in the competition payload, or a results response that is the staged envelope.

**Tech Stack:** Framework7 + Vue 3 (`<script setup>`), Pinia, TanStack Query, vue-i18n, Axios, Vitest 1.6 (node environment, components server-rendered).

**Spec:** `/var/sites/problemator_backend/docs/superpowers/specs/2026-11-28-stages-all-types-design.md` (sections 3.7, 4.2, row C of section 6, and its final "Rulings") and `/var/sites/problemator_backend/docs/superpowers/specs/2026-11-25-competition-stages-design.md` (5.8). Backend counterpart, whose contract is restated below: `/var/sites/problemator_backend/.worktrees/stages-slice-c/docs/superpowers/plans/2026-11-29-stages-slice-c-backend.md`.

**Where the design and the brief differ from the code (verified at `995f911`; follow this plan):**
- The brief says the mobile repository has no test runner. It has one: `npm test` = `vitest run --config vitest.config.js`, about 70 files under `test/`, node environment, components rendered with `@vue/server-renderer` and Framework7 stubbed (see `test/compEntryRows.test.js`). No test setup is added; new logic goes into helper modules with unit tests in that style, and components get server-render tests.
- Design 4.2 expects staged results to be blank in the app. Read from the code: for a staged IFSC 2024 competition `ShowResults.vue` (:43-129) looks for `results.qualifying/semifinal/final/overall`, finds none and prints "No qualification results" in every tab: blank, as the design says. For the three staged points types the legacy points block (:3-39) DOES render the overall envelope, as one table per category whose Points column mixes final scores of finalists with qualifier scores of everyone else, unlabelled. Both are replaced by the staged block.
- The results request (`api.getCompResults`, `api.js:199-202`) sends `?json=true&key=` and no stage; the query keys are `['comp-results', id]` and `['public-comp-results', id]` (`queryKeys.js:242-253`).
- Design 4.2 says `SportJudging.vue` dereferences `prob.colour.name`. It is already guarded (`prob.colour?.name ?? ''`, :66, :71). Nothing to fix.
- Design 4.2 asks for translated stage names. Stage names are typed by the organiser and are shown as given; only the app's own sentences are translated.
- **Offline and retried writes, as they really work:** there is no service-worker queue (workbox only precaches assets and serves navigations, `workbox-config.js`), no persisted mutation queue, and mutations are never retried automatically (`queryClient.js` sets `retry: 2` for queries only). The one queue is `helpers/ladderSync.js` behind `useCheckpointLadders.js`: in memory, per route, newest state wins; a failed write stays on screen with a Retry button and is sent again by Retry or by the next tap. It treats only 400 and 403 as final (:149); a 422 counts as retryable. So a permanent 422 cannot loop by itself, but today it leaves unsaved taps on screen, a Retry that can never succeed, and one more doomed request per tap. Tick saves show only "Not saved." (`CompetitionEntry.vue:580-581`).
- `judging/BoulderJudging.vue` posts tops, lists and deletes ascents through an external legacy host (`https://pwa.problemator.fi/t/problemator/competitions/contender/...`, :28, :104-170), which the backend gate does not cover, and `SportJudging.vue` deletes through `api.removeCompAscent`, whose backend route is broken (it answers an error). For a competition with stages both use the gated backend API instead; for every other competition they are left exactly as they are.

## Backend contract this plan relies on

- `GET /api/v03/competitions/{id}` and `/api/v03/compkey/competitions/{id}` carry, for a staged competition only: `stages` (`[{id, name, sort, status: 'open'|'locked'}]`), `current_stage_id` (earliest stage that is not locked, or null), `my_stage_ids` (stages the signed-in or key-identified climber has an entry in), `stage_entries` (`{[stageId]: [{contender_id, category_id}]}`). Every route has `pivot.stage_id`; null means the first stage. An older backend, and a competition that is not staged, send none of the four keys.
- Writes and deletes of ticks, ascents and checkpoints in a staged competition with two or more stages can answer 422 `{error, message, stage_id, stage_name, problemid}` with `error` `stage_locked` or `not_in_stage`. Nothing was saved or deleted.
- Results: `GET .../competitions/{id}/results/?json=true` answers, for a staged competition, the envelope `{view: 'overall'|'stage', comp, stage, stages, columns, results}`; `&stage=<id>` selects a stage; `results` is `{[categoryId]: {category, results: [row, ...]}}` (best first) or `[]` when empty; `columns` is `[{key, label, kind: 'num'|'score'}]`; rows carry `position`, `tied`, `climber` (`id, etunimi, sukunimi, team, maa`), `score` and the keys the columns name; overall rows also `stage_id` (the deepest stage reached) and `stage_position`.
- For a staged variable-points competition `points_per_route` keeps its shape and is figured per stage. `GET .../route-stats` gives, for a staged competition, per problem `stage_id`, `participants` and `participants_by_category` next to today's keys.
- New: `DELETE /api/v03/competitions/{comp}/ascents/{tick}` deletes a judged ascent (judges only; 403, 404 `ascent_not_found`, 422 stage refusal).

## Global Constraints

- **Work ONLY in `/Users/jannunen/worktrees/mobile-stages-slice-c`** (branch `feat/stages-slice-c-mobile`). The checkout `/Users/jannunen/f7_problemator` holds uncommitted work of the owner: never edit, stage, stash, reset or run git commands there. `node_modules` in the worktree is a symlink into it (untracked): use it, never `npm install`. Never `git add -A`; add the files of the task by path.
- Gates: `npx vitest run --config vitest.config.js <ONE test file>` per run; `npm run lint` (no errors, and no more warnings than the baseline recorded in Task 1, about 153); `npm run build` (vite, workbox, `scripts/verify-precache-consistency.mjs`) in Task 6.
- **Nothing is flag-gated; everything is data-gated.** `compStageList(comp)` is empty for a competition without `stages`, with one stage, or served by an older backend: then no stage element renders, every list, count, request and message is today's. The staged results block renders only for a response that `isStagedEnvelope`.
- Old installed versions of the app keep listing every route; the server gate protects the data. Nothing here tries to change that.
- Exact copy. Add to `src/js/i18n/locales/en.json` and `fi.json` a top-level `stages` group; the other locales fall back to English (`fallbackLocale: 'en'`, `app.js:78`):

  | key | en | fi |
  |---|---|---|
  | `stages.stage` | Stage | Vaihe |
  | `stages.overall` | Overall | Kokonaistulos |
  | `stages.closed` | closed | suljettu |
  | `stages.stage_closed` | This stage is closed. Its results can no longer be changed. | Tämä vaihe on suljettu. Sen tuloksia ei voi enää muuttaa. |
  | `stages.not_in_stage` | You are not in this stage. | Et ole mukana tässä vaiheessa. |
  | `stages.contender_not_in_stage` | This contender is not in this stage. | Kilpailija ei ole mukana tässä vaiheessa. |
  | `stages.refused_locked` | Not saved: this stage is closed. | Ei tallennettu: tämä vaihe on suljettu. |
  | `stages.refused_not_in_stage` | Not saved: you are not in this stage. | Ei tallennettu: et ole mukana tässä vaiheessa. |
  | `stages.no_results` | No results yet. | Ei vielä tuloksia. |
  | `stages.position` | Pos | Sija |
- Routes of a competition may be virtual (no colour, no tag, no grade): every new template reads those through `?.` with a fallback, as the existing rows do.
- Commit locally after each task with the `Co-Authored-By` trailer given to your session. Never push, never open a PR: merging to `main` deploys the PWA.
- Out of scope: start lists; the registration screens; sport columns (slice D); a public web results page (slice E); the non-staged judging sheet's use of the legacy host; raising or lowering the lint baseline.

## Review Focus

- A competition without `stages` (not staged, one stage, or an older backend): no chips, every route listed, the tick counter, results, points per route and judging exactly as today. Pinned in Tasks 1, 2, 3, 5.
- The stage is closed while the climber is entering points: the next save is refused, the climber reads why, the competition is refetched so the rows lock, the ladder goes back to what the server has, and no Retry is offered. Pinned in Task 4.
- A climber who did not reach the final opens the competition during the final: the final's routes are shown read-only under "You are not in this stage."; they can switch to the closed qualifier and see their own ticks there. Pinned in Tasks 1, 3.
- The 45-second results refresh and the 27-second points refresh arrive while a stage is chosen: the chosen stage stays; it only follows the competition's current stage while the user has not chosen one. Pinned in Tasks 1, 2.
- A stage nobody is in yet (the final before the qualifier closes): the results response has `results: []` (an array, not an object): "No results yet.", no error. Pinned in Task 2.
- A results response without `columns` (a backend between slices) still shows Tops and Points; a score of 0 prints 0; `173.39999999999998` prints `173.4`; a missing value prints nothing. Pinned in Task 2.
- A payload with `stages` but without `my_stage_ids` (should not happen) treats the climber as entered, so the server stays the judge and nobody is locked out by a client guess. Pinned in Task 1.
- A judge switching stage with a contender chosen who is not in the new stage: the contender is cleared. Pinned in Task 5.

## File Structure

- Create `src/js/helpers/compStages.js`, `src/js/helpers/stagedResults.js`, `src/js/useCompStage.js`, `src/components/comps/StageChips.vue`, `src/components/comps/StagedResults.vue`; tests `test/compStages.test.js`, `test/stagedResults.test.js`, `test/useCompStage.test.js`, `test/stagedResultsView.test.js`, `test/compEntryStages.test.js`, `test/judgingStages.test.js`.
- Modify `src/js/api.js`, `src/js/queryKeys.js`, `src/js/mutations.js`, `src/js/useCheckpointLadders.js`, `src/components/comps/ShowResults.vue`, `CompetitionEntry.vue`, `PublicCompetitionEntry.vue`, `PointsPerRoute.vue`, `src/components/judging/JudgingComponent.vue`, `BoulderJudging.vue`, `SportJudging.vue`, `src/js/i18n/locales/en.json`, `fi.json`; tests `test/queryKeys.competition.test.js`, `test/useCheckpointLadders.test.js`, `test/compEntryRows.test.js` (only where a task names it).

---

### Task 1: Stage helpers, the chosen-stage composable, chips and copy

**Files:** Create `src/js/helpers/compStages.js`, `src/js/useCompStage.js`, `src/components/comps/StageChips.vue`, `test/compStages.test.js`, `test/useCompStage.test.js`; Modify `src/js/i18n/locales/en.json`, `fi.json`.

**Interfaces:** Produces (exact):
- `compStages.js`:
  - `compStageList(comp): object[]`: a copy of `comp.stages` sorted by `sort` then `id` when it is an array of two or more objects with an `id`; otherwise `[]`.
  - `defaultStageId(comp)`: with `list = compStageList(comp)`: `comp.current_stage_id` when it is the id of one of them (compared as strings; the stage's own id is returned); else the first whose `status` is not `'locked'`; else the last; `null` for an empty list.
  - `problemStageId(problem, list)`: `problem.pivot?.stage_id` when not null or undefined, else `list[0].id`.
  - `problemsOfStage(problems, list, stageId): object[]`: `problems` unchanged (same array) when `list` is empty or `stageId` is null; else those whose `problemStageId` equals `stageId` (as strings).
  - `isInStage(comp, stageId): boolean`: true when `comp.my_stage_ids` is not an array; else whether it contains `stageId` (as strings).
  - `stageBlock(comp, stageId): 'locked'|'not_in_stage'|null`: null when `compStageList(comp)` is empty or the stage is unknown; `'locked'` when its `status` is `'locked'`; `'not_in_stage'` when `!isInStage`; else null.
  - `judgeStageBlock(comp, stageId): 'locked'|null` (judges are not entrants).
  - `blockMessageKey(block): string|null`: `'stages.stage_closed'`, `'stages.not_in_stage'`, null.
  - `stageRefusal(error): {reason, stageId, problemId}|null`: for `error?.response?.status === 422` with `data.error` `'stage_locked'` or `'not_in_stage'`: `{reason: data.error, stageId: data.stage_id ?? null, problemId: data.problemid ?? null}`; otherwise null.
  - `refusalMessageKey(refusal, {judge = false} = {}): string`: `'stages.refused_locked'` for `stage_locked`; for `not_in_stage` `'stages.contender_not_in_stage'` when `judge`, else `'stages.refused_not_in_stage'`.
  - `stageEntrants(comp, stageId, contenders): object[]`: `contenders` unchanged when `comp.stage_entries?.[stageId]` is not an array; else those whose `id` is a `contender_id` there, each once, original order.
  - `entryCategoryId(comp, stageId, climberId, fallback)`: `category_id` of the climber's first entry in `comp.stage_entries?.[stageId]`; `fallback` when the list is missing or has none for them.
  - `routeStatTotals(routeStats, problemStats, categoryId): {total, category}`: `total` = `problemStats.participants ?? routeStats.total_participants ?? 0`; `category` = null when `categoryId` is null, else `problemStats.participants_by_category?.[categoryId] ?? routeStats.participants_by_category?.[categoryId] ?? 0` (the per-problem map is used only when `problemStats.participants` is present).
- `useCompStage(comp)` (`comp` a getter): returns `{ stages, stageId, select, block, judgeBlock, problemsOf }`: `stages` (computed `compStageList`), `stageId` (computed: the user's choice while it is still a stage of the list, else `defaultStageId`), `select(id)` (stores the choice), `block` / `judgeBlock` (computed), `problemsOf(problems)` (`problemsOfStage` for the chosen stage).
- `StageChips.vue`: props `stages` (Array), `modelValue`; emits `update:modelValue`. Renders nothing for fewer than two stages; otherwise `<div class="stage-chips" role="group" :aria-label="t('stages.stage')" data-test="stage-chips">` with one `<button type="button">` per stage: text `name`, plus ` (${t('stages.closed')})` when locked; `aria-pressed` on the chosen one.
- The `stages` locale group of Global Constraints in `en.json` and `fi.json`.

- [ ] **Step 1: Record the baseline.** Run `npm run lint` on the untouched branch and note the warning count and that there are 0 errors; run `npm test` once and note totals. A failure here is pre-existing: report it, do not fix it.
- [ ] **Step 2: Write the failing tests.**
  `test/compStages.test.js` (fixtures `Q = {id: 31, name: 'Qualifying', sort: 1, status: 'locked'}`, `F = {id: 32, name: 'Final', sort: 2, status: 'open'}`):
  - `test_compStageList_is_empty_without_two_stages` (`{}`, `{stages: null}`, `{stages: [Q]}`, `null`: `[]`; `{stages: [F, Q]}`: `[Q, F]`).
  - `test_defaultStageId_prefers_current_stage_id_then_first_open_then_last` (`current_stage_id` 32 and `'32'`: 32; missing: 32; both open: 31; both locked: 32; no stages: null).
  - `test_problemsOfStage_puts_null_stage_id_in_the_first_stage_and_returns_the_same_array_without_stages`.
  - `test_isInStage_reads_my_stage_ids_and_is_true_when_they_are_missing` (`[31]`: 31 true, 32 false, `'31'` true; undefined: true).
  - `test_stageBlock_locked_wins_over_not_in_stage_and_is_null_without_stages` (Q with `my_stage_ids: []`: `'locked'`; F with `[31]`: `'not_in_stage'`; F with `[31, 32]`: null; `{stages: [Q]}`: null; unknown stage id: null).
  - `test_judgeStageBlock_ignores_entries`.
  - `test_stageRefusal_reads_only_422_with_a_stage_code` (the two codes; null for 422 `{message: 'x'}`, for 400 with `stage_locked`, for a network error without a response, for null).
  - `test_refusalMessageKey` (three results as specified).
  - `test_stageEntrants_filters_by_stage_entries_and_returns_everyone_when_unknown`.
  - `test_entryCategoryId_uses_the_stage_entry_then_the_fallback`.
  - `test_routeStatTotals_prefers_the_per_problem_numbers` (`{participants: 6, participants_by_category: {7: 3}}` gives `{total: 6, category: 3}`; a problem without `participants` uses the top-level numbers and ignores a stray per-problem map).
  - `test_every_stages_key_exists_in_en_and_fi` (reads both JSON files; the ten keys are non-empty strings; `en` values equal the table).
  `test/useCompStage.test.js`: `test_stage_follows_the_current_stage_until_the_user_chooses` (a reactive comp whose `current_stage_id` changes 31 -> 32: `stageId` follows; after `select(31)` a further change does not move it); `test_a_choice_that_is_no_longer_a_stage_falls_back_to_the_default`; `test_block_and_problemsOf_follow_the_chosen_stage`; `test_everything_is_inert_without_stages` (`stages` `[]`, `stageId` null, `block` null, `problemsOf(x)` is `x`).
- [ ] **Step 3: Run** the two files, one run each. Expected FAIL.
- [ ] **Step 4: Implement** the helpers, the composable, the chip component and the locale entries.
- [ ] **Step 5: Run** the two files, then `npm run lint`. Expected PASS, warnings not above the baseline.
- [ ] **Step 6: Commit** `feat(stages): stage helpers, chosen-stage composable, chips and copy`.

### Task 2: Staged results

**Files:** Create `src/js/helpers/stagedResults.js`, `src/components/comps/StagedResults.vue`, `test/stagedResults.test.js`, `test/stagedResultsView.test.js`; Modify `src/js/api.js` (:199-202), `src/js/queryKeys.js` (:242-253), `src/components/comps/ShowResults.vue`, `CompetitionEntry.vue` (:177-179), `PublicCompetitionEntry.vue` (:12-14), `test/queryKeys.competition.test.js`.

**Interfaces:** Consumes `StageChips.vue` and the `stages` copy (Task 1). Produces:
- `stagedResults.js`:
  - `isStagedEnvelope(data): boolean`: `data` is an object, `data.view` is `'overall'` or `'stage'`, `data.stages` is an array.
  - `envelopeColumns(data)`: `data.columns` filtered to entries with a string `key` and `label` when at least one remains; else `[{key: 'amountTops', label: 'Tops', kind: 'num'}, {key: 'olympicPoints', label: 'Points', kind: 'score'}]`.
  - `envelopeCategories(data): {category, rows}[]`: `[]` when `data.results` is an array or missing; else one entry per key in ascending numeric key order, `rows` = that entry's `results` as an array (an object is read with `Object.values`), order kept.
  - `envelopeCell(row, column)`: `row[column.key]`; for key `score`, `row.olympicPoints` when `row.score` is null or undefined; a number in a `kind: 'score'` column is rounded to 2 decimals; null or undefined gives `''`.
  - `columnLabelKey(column): string|null`: `'results.tops'` for `amountTops`, `'results.checkpoints'` for `amountCheckpoints`, `'results.points'` for `score`, `olympicPoints` and `points`; null otherwise (the caller then prints `column.label`).
  - `rowName(row): string`: `"etunimi sukunimi"` from `row.climber`, else `row.climbername`, else `''`.
  - `stageName(data, stageId): string` (`''` when unknown).
- `api.getCompResults(payload, prefix = '')`: appends `&stage=<payload.stage>` only when `payload.stage` is not null or undefined; otherwise the URL is exactly today's.
- `queries.compResults(compid, stage)` and `queries.publicCompResults(compid, pointEntryKey, stage)`: `stage` optional (value, ref or getter). Without a stage the query key and request are today's (`['comp-results', id]`, `['public-comp-results', id]`); with one the key gains the stage id as a third element and the request carries it.
- `StagedResults.vue`: props `envelope` (Object, the response the parent already polls), `compid` (Number or String), `pointEntryKey` (String, optional: when given the public query is used). Shows `<StageChips>`-style buttons "Overall" (`t('stages.overall')`) plus one per `envelope.stages` entry when there are two or more stages (none for one stage); the overall view shows `envelope`; a chosen stage is fetched with the query above (`refetchInterval` 45 s) and the table shows the last loaded response of the chosen view. Per category: the category name, then a table with header `t('stages.position')`, `t('results.name')`, `t('results.team')`, one per column (`t(columnLabelKey)` or the backend label), and in the overall view of a multi-stage competition a last column `t('stages.stage')` with `stageName(data, row.stage_id)`. Cells: `row.position`, `rowName(row)`, `row.climber?.team`, `envelopeCell`. No category: `<p data-test="staged-no-results">{{ t('stages.no_results') }}</p>`. Root element `data-test="staged-results"`.
- `ShowResults.vue`: new optional props `envelope` (Object) and `compid`, `pointEntryKey`. When `isStagedEnvelope(envelope)` it renders only `<StagedResults>`; otherwise exactly today's template. Both parents pass `:envelope="compResults"`, `:compid="comp.id"` (the public one also `:point-entry-key`), keeping `:results="compResults.results"`.

- [ ] **Step 1: Write the failing tests.**
  `test/stagedResults.test.js`: `test_isStagedEnvelope` (true for `{view: 'overall', stages: []}` and `{view: 'stage', stages: [..]}`; false for a legacy `{cups, comp, results, categories}`, for null, for `{view: 'overall'}`); `test_envelopeColumns_uses_the_backend_columns_and_falls_back_to_tops_and_points` (fallback for `{}`, `{columns: []}`, `{columns: [{label: 'x'}]}`); `test_envelopeCategories_handles_an_empty_array_and_orders_by_category_id` (`results: []` gives `[]`; keys `'12'`, `'3'` give 3 then 12; a `results` object inside a category is read as a list); `test_envelopeCell_rounds_scores_keeps_zero_and_blanks_missing` (`173.39999999999998` in a score column is `173.4`; `0` is `0`; undefined is `''`; `score` falls back to `olympicPoints`; a `num` column is not rounded); `test_columnLabelKey`; `test_rowName` (climber, `climbername`, neither); `test_stageName`.
  `test/queryKeys.competition.test.js`: keep the existing `queries.compResults` tests; add `test_compResults_with_a_stage_has_its_own_key_and_sends_the_stage` (key `['comp-results', 7, 32]`; `api.getCompResults` called with `{compid: 7, stage: 32}`), `test_compResults_without_a_stage_is_unchanged` (key `['comp-results', 7]`, payload `{compid: 7}`), and the same pair for `publicCompResults`.
  `test/stagedResultsView.test.js` (server-rendered as in `test/compEntryRows.test.js`): `test_overall_view_lists_categories_rows_columns_and_the_stage_reached` (envelope with stages Q, F, columns Tops/Checkpoints/Points, two categories: the HTML has both category names, the header cells, `Final` in the row of a finalist, the buttons Overall, Qualifying, Final); `test_single_stage_envelope_has_no_view_buttons_and_no_stage_column`; `test_empty_results_say_no_results_yet`; `test_envelope_without_columns_shows_tops_and_points_from_olympic_points`; `test_show_results_renders_the_staged_block_for_an_envelope_and_the_legacy_table_otherwise` (`ShowResults` with a staged IFSC 2024 envelope: has `data-test="staged-results"` and not the text `No qualification results`; with a legacy variable-points payload: no `data-test="staged-results"` and the legacy table).
- [ ] **Step 2: Run** the three files, one run each. Expected FAIL on the new tests only.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the three files, then `test/compEntryRows.test.js` and `test/singleCompetitionPageView.test.js` (one run each), then `npm run lint`. Expected PASS.
- [ ] **Step 5: Commit** `feat(stages): staged results in the app, per stage and overall`.

### Task 3: Climber entry shows one stage and says when it cannot be scored

**Files:** Modify `src/components/comps/CompetitionEntry.vue`, `PublicCompetitionEntry.vue`, `PointsPerRoute.vue`; Test `test/compEntryStages.test.js` (new).

**Interfaces:** Consumes Task 1 (`useCompStage`, `blockMessageKey`, `entryCategoryId`, `routeStatTotals`, `StageChips`). Produces, identically in both entry components (`comp` prop unchanged), only when `useCompStage(() => props.comp).stages` has entries; otherwise nothing below applies and every value is computed as today:
- `<StageChips>` above the route list, bound to the composable.
- `sortedProblems` sorts as today over `problemsOf(props.comp.problems ?? [])`; the sport category filter compares `bind_to_category` with `entryCategoryId(comp, stageId, climberId, <today's registration serieid>)`.
- The tick counter counts the ticked routes among `sortedProblems`.
- When `block` is not null: `<div class="p-banner p-banner--info ce-notice" data-test="stage-block">` with `t(blockMessageKey(block))` above the list, and every control that today is disabled or hidden by `!compOngoing` (ladders, steppers, save and tick buttons, the swipe-to-delete action and the trash button) is disabled or hidden the same way. The rows and the climber's existing ticks stay visible.
- `PointsPerRoute.vue`: new optional prop `problemIds` (Array, default null); when given, each category lists only the problems whose `id` is in it. Both parents pass the ids of `sortedProblems` when stages exist, nothing otherwise.
- `CompetitionEntry.vue` route details: totals and percentages use `routeStatTotals(routeStats, stats, categoryId)` with `categoryId` = the entry category of the chosen stage.

- [ ] **Step 1: Write the failing tests** (`test/compEntryStages.test.js`, harness of `test/compEntryRows.test.js`; competition type `variable_points`, routes 101 (`stage_id` null), 102 (31), 201 and 202 (32, virtual: `colour: null`, `tag: null`), stages Q, F; the signed-in climber registered):
  - `test_without_stages_every_route_is_listed_and_no_chips_or_banner` (the same competition without `stages`: four rows, no `data-test="stage-chips"`, no `data-test="stage-block"`; and with a one-stage list the same).
  - `test_current_open_stage_lists_only_its_routes` (Q open, `current_stage_id` 31, `my_stage_ids` `[31]`: rows for 101 and 102 only; the counter total is 2; chips Qualifying and Final).
  - `test_final_is_shown_read_only_to_a_climber_who_is_not_in_it` (Q locked, `current_stage_id` 32, `my_stage_ids` `[31]`: rows 201, 202; banner text `You are not in this stage.`; the entry controls are disabled as they are when the competition is not ongoing).
  - `test_finalist_can_enter_the_final` (`my_stage_ids` `[31, 32]`: no banner, controls enabled).
  - `test_virtual_routes_of_a_stage_render_without_colour_or_tag`.
  - `test_older_backend_with_stages_but_no_my_stage_ids_does_not_block`.
  - `test_points_per_route_lists_only_the_given_problems` (`PointsPerRoute` rendered with `problemIds` `[201]`: one problem per category; without the prop: all).
  - `test_route_stats_use_the_stage_s_participants` (stats `{total_participants: 80, problems: {201: {total_ascents: 3, participants: 6}}}`: the rendered climbed/total is 3 of 6).
  - The same first three for `PublicCompetitionEntry`.
- [ ] **Step 2: Run** `npx vitest run --config vitest.config.js test/compEntryStages.test.js`. Expected FAIL.
- [ ] **Step 3: Implement** in both components and `PointsPerRoute.vue`.
- [ ] **Step 4: Run** the file, then `test/compEntryRows.test.js`, `test/pointsPreview.test.js`, `test/singleCompetitionPageView.test.js` (one run each), then `npm run lint`. Expected PASS, the existing files unedited.
- [ ] **Step 5: Commit** `feat(stages): climbers see and score one stage at a time`.

### Task 4: A stage refusal is final, explained, and refreshes the competition

**Files:** Modify `src/js/useCheckpointLadders.js` (:138-187, :215-240), `src/components/comps/CompetitionEntry.vue` (:462-478, :542-581 and the ladder options), `PublicCompetitionEntry.vue` (its twins); Test `test/useCheckpointLadders.test.js`, `test/compEntryStages.test.js`.

**Interfaces:** Consumes `stageRefusal`, `refusalMessageKey` (Task 1). Produces:
- `useCheckpointLadders(options)`: new optional option `onStageRefusal(refusal)` (default no-op). For an error where `stageRefusal(err)` is not null, in the queued write (`onFailed`), the top save, the un-top and the correction paths alike: the route's inline message is `t(refusalMessageKey(refusal))`; the route's ladder is set back to the server state (as the 400/403 branch does); nothing is recorded in `failed` (so no Retry is offered and a later tap does not resend the refused state); the competition-wide `lockedReason` is NOT set (the refusal concerns one stage); `onStageRefusal(refusal)` is called once per refused request. Every other error behaves as today.
- Both entry components pass `onStageRefusal` and use the same handler for their own writes (`doTick`, `saveSportScore`, `onDeleted`, the ladder's `deleteTop`): on a stage refusal they `toaster(t(refusalMessageKey(refusal)))` instead of today's generic toast and invalidate the competition query (`['competition', asCompId(comp.id)]`, respectively `['public-competition', ...]`) so `stages` and `my_stage_ids` are re-read and Task 3's banner and locks appear. Every other failure keeps today's toast.

- [ ] **Step 1: Write the failing tests.**
  `test/useCheckpointLadders.test.js` (existing harness; a refusal is `{response: {status: 422, data: {error: 'stage_locked', stage_id: 31, problemid: 1}}}`): `test_a_stage_refusal_shows_the_reason_restores_the_server_state_and_offers_no_retry` (after the refused write: `errors.value[pid]` is the `stages.refused_locked` text, the ladder state equals the one built from the server data, `act(prob, 'retry')` sends nothing, a later `try` sends a state built on the server state, not the refused one); `test_a_stage_refusal_does_not_lock_the_other_ladders` (`lockedReason.value` stays null); `test_a_stage_refusal_calls_onStageRefusal_once`; `test_not_in_stage_uses_its_own_text`; `test_a_refused_top_tick_keeps_the_zones_and_offers_no_retry`; `test_a_plain_422_is_still_retryable_as_before` (`{error: undefined, message: 'checkpoint is outside the defined checkpoints'}`: `comps.checkpoint_invalid`, Retry resends).
  `test/compEntryStages.test.js`: `test_a_refused_tick_tells_the_climber_and_refetches_the_competition` (`api.saveTick` rejects with the refusal: the toaster mock receives `Not saved: this stage is closed.`; the query client's invalidation for `['competition', id]` ran); `test_a_refused_delete_does_the_same`; `test_any_other_tick_failure_keeps_the_generic_message` (`Not saved.`).
- [ ] **Step 2: Run** the two files, one run each. Expected FAIL on the new tests only.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the two files, then `test/ladderSync.test.js`, `test/mutations.ticks.test.js`, `test/compEntryRows.test.js` (one run each), then `npm run lint`. Expected PASS.
- [ ] **Step 5: Commit** `fix(stages): a write refused for a stage reason is explained and never retried`.

### Task 5: Judging one stage at a time, through the gated API

**Files:** Modify `src/components/judging/JudgingComponent.vue`, `BoulderJudging.vue`, `SportJudging.vue`, `src/js/api.js`, `src/js/mutations.js`; Test `test/judgingStages.test.js` (new).

**Interfaces:** Consumes Task 1 (`useCompStage`, `judgeStageBlock` through the composable's `judgeBlock`, `stageEntrants`, `entryCategoryId`, `stageRefusal`, `refusalMessageKey`, `StageChips`). Produces:
- `compStages.js` gains `judgeAddPayload({comp, stages, stageId, contender, numbersText, triesTop, triesBonus}): {payload, unknown}|null`: null when `stages` is empty; otherwise the typed numbers (split on commas and whitespace, blanks dropped) are matched against `String(pivot.num)` of `problemsOfStage(comp.problems, stages, stageId)`, giving `payload` = `{comp_id: comp.id, contender, routeid: <problem ids in input order, each once>, tries_top: triesTop, tries_bonus: triesBonus}` and `unknown` = the numbers that matched nothing (each once).
- `api.removeJudgeAscent({compid, tickid})`: `DELETE endpoint + "/competitions/" + compid + "/ascents/" + tickid`; `mutations.removeJudgeAscent()` wrapping it (no cache work, like `addCheckpointJudging`).
- `JudgingComponent.vue`: owns `useCompStage(() => comp.value)`; renders `<StageChips>` when stages exist and passes `:stages`, `:stage-id` and `:stage-closed` (`judgeBlock === 'locked'`) to `BoulderJudging` and `SportJudging`.
- `BoulderJudging.vue` and `SportJudging.vue`: new optional props `stages` (Array, default `[]`), `stageId` (default null), `stageClosed` (Boolean, default false). With an empty `stages` both behave exactly as today, legacy host calls included. With stages:
  - route lists (the checkpoint problem select, the sport route select) show `problemsOfStage(comp.problems, stages, stageId)`; the sport category filter uses `entryCategoryId(comp, stageId, climber.id, climber.serieid)`;
  - contender hits (`BoulderJudging`: from `comp.paidregistrations`; `SportJudging`: the answer of `api.findContenderInComp`) are passed through `stageEntrants(comp, stageId, hits)`;
  - when `stageId` changes, the chosen routes are cleared, and the chosen contender too when they are not among the new stage's entrants;
  - `stageClosed`: a `data-test="stage-block"` banner with `t('stages.stage_closed')`, and the add, checkpoint and delete buttons are disabled;
  - `BoulderJudging`'s plain "add ascent" form: `judgeAddPayload` builds the request; any `unknown` number: a toast naming them and nothing is sent; otherwise `api.addCompAscent(payload)`; the ascent list comes from `api.fetchCompAscents({compid, contenderid})`, filtered to the chosen stage by each row's `stage_id` (null = first stage), showing `num`, `tries`, `tries_bonus`; delete uses `removeJudgeAscent` with the row's `tickid`. The external legacy host is not called for a competition with stages.
  - `SportJudging`'s delete uses `removeJudgeAscent`.
  - a stage refusal of any of these shows `toaster(t(refusalMessageKey(refusal, {judge: true})))`; every other failure keeps today's handling.

- [ ] **Step 1: Write the failing tests** (`test/judgingStages.test.js`; server-rendered where a render is asserted; `@js/api.js` and `axios` mocked; the Task 3 fixture with `stage_entries` `{31: [three contenders], 32: [one]}`):
  - `test_removeJudgeAscent_calls_the_two_parameter_route` (`axios.delete` called with a URL ending `/competitions/7/ascents/55`).
  - `test_judging_component_without_stages_renders_no_chips_and_passes_empty_stage_props`.
  - `test_judging_component_with_stages_renders_chips_and_passes_the_current_stage`.
  - `test_boulder_judging_lists_only_the_chosen_stage_s_routes` (the checkpoint problem select has the final's two routes).
  - `test_sport_judging_lists_only_the_chosen_stage_s_routes`.
  - `test_closed_stage_shows_the_banner_and_disables_scoring` (both components).
  - `test_judgeAddPayload_is_null_without_stages` (so the caller keeps the legacy host path).
  - `test_judgeAddPayload_resolves_numbers_inside_the_chosen_stage` (numbers `'1, 2'` in the final give `{payload: {comp_id: 7, contender: 501, routeid: [201, 202], tries_top: 2, tries_bonus: 1}, unknown: []}`; in the qualifier the same text gives 101 and 102).
  - `test_judgeAddPayload_reports_unknown_numbers_and_duplicates_once` (`'1,9,1'` gives `routeid: [201]`, `unknown: ['9']`).
  - `test_refusal_copy_for_a_judge` (`refusalMessageKey` with `{judge: true}` resolves in `en` to `This contender is not in this stage.` and `Not saved: this stage is closed.`).
  The handlers themselves are not reachable from a server render; their branching is the one `judgeAddPayload(...) === null` check, verified by reading in review and by Task 6's grep.
- [ ] **Step 2: Run** `npx vitest run --config vitest.config.js test/judgingStages.test.js`. Expected FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the file, then `test/compStages.test.js`, `test/api.checkpoint.test.js`, `test/mutations.competition.test.js` (one run each), then `npm run lint`. Expected PASS.
- [ ] **Step 5: Commit** `feat(stages): judges score one stage at a time through the gated API`.

### Task 6: Whole-slice verification

- [ ] **Step 1: Run** `npm run lint` (0 errors, warnings not above the Task 1 baseline), then `npm test` once (the whole suite; totals = the Task 1 baseline plus the new tests, no new failure), then `npm run build` (must end with the precache consistency check passing).
- [ ] **Step 2: Confirm** `git diff origin/main --stat` lists only the files of this plan's File Structure; `git status --short` shows only `node_modules` untracked; `grep -rn "pwa.problemator.fi" src` finds it only in `BoulderJudging.vue`, on the path taken when there are no stages; `git -C /Users/jannunen/f7_problemator status --short | wc -l` is the same number as before the work started (that checkout was not touched).
- [ ] **Step 3: Record** the totals and what could not be checked without a device and a backend with slice C (a real refusal while entering, the results of a real staged competition, the judging sheet); commit any fixups as `chore(stages): mobile slice C fixups`.

## Hand-off notes

- **Needs from the backend plan:** the four payload keys, the refusal bodies, the envelope (`columns`, `score`, `stage_id`, `stage_position`), per-stage `points_per_route` and route stats, the judge delete route. From the dashboard plan: nothing.
- **Release order:** backend, dashboard, then this. Merging to mobile `main` deploys the PWA. Deploying this before the backend is safe for entry (no `stages` key, so nothing changes) and for results of staged competitions (the envelope is served by the current backend already: the staged results block starts working at once, with Tops and Points when `columns` is missing). Only the judge delete needs the backend first, and it is used only for competitions whose payload already has `stages`, which only that backend sends.
- **After the backend is live but before this ships,** an installed app shows a refused tick as "Not saved." and a refused ladder write as "That checkpoint is not valid for this problem." with a Retry that cannot succeed. That is the old-client behaviour the design accepts (3.7).
- **Not verifiable here:** behaviour on a device with poor signal; the judging sheet's ascent list against real data (its rows change from the legacy host's shape to the API's for competitions with stages).
- **Known gaps:** the non-staged bouldering judging sheet still writes through the external legacy host with a hard-coded key; the final cannot be closed, so its routes stay enterable for finalists until the organiser locks the competition.
