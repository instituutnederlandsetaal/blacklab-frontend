<template>
	<QueryForm :runtime="runtime" :loading="loading" @submit="form.submit" @reset="form.reset" />
	<p v-if="submissionError" role="alert" class="text-danger" :class="containerClass">{{ $t(submissionError) }}</p>
	<QuerySummary v-if="resultsVisible" :query="summary" class="cf-panel cf-panel-lg" :class="containerClass" id="summary" />
	<Debug v-if="resultsVisible" is="div" class="cf-panel cf-panel-lg" :class="containerClass" style="background: #f5f5f5 !important; color: 333">
		Full query:
		<table class="table" style="margin: 0; table-layout: auto">
			<template v-for="(v, k) in activeSearchParameters">
				<tr v-if="v != undefined && v != ''">
					<th>{{ k }}</th>
					<td style="white-space: pre">{{ v }}</td>
				</tr>
			</template>
		</table>
	</Debug>
	<Results v-show="resultsVisible" id="results" :class="containerClass" />
</template>

<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core';
import { computed, inject, onMounted, onScopeDispose, provide } from 'vue';
import { useRouter } from 'vue-router';

import { usePageBootstrap } from '@/app/router/page-bootstrap';
import { useLayout } from '@/app/shell/layout';
import { useCustomizations } from '@/customization-api/internal/internal-api';
import { inspectedSearchKey } from '@/devtools/inspected-search';
import { useCorpus, useCorpusContextLoader } from '@/features/corpus/corpus-context';
import { runHooks } from '@/interop/hooks';
import { createLegacySearchStoreGlobals } from '@/interop/legacy-store-adapters/search';
import { useCustomizationsReady } from '@/interop/page-customization-setup';
import { installLegacyStoreGlobals } from '@/interop/window-globals';
import { QueryHistory, queryHistoryKey } from '@/pages/search/history/query-history';
import { createSearchFormSession } from '@/pages/search/model/form/search-form-session';
import { createSearchFormSystem } from '@/pages/search/model/form/search-form-system';
import { DEFAULT_RESULT_CONTEXT_SIZE, resultContextSizeKey } from '@/pages/search/model/results/result-context-size-injection';
import { ResultsState, defaults, resultsStateKey } from '@/pages/search/model/results/results-state';
import { createSubmittedSearch } from '@/pages/search/model/submitted-search';
import { createSearchNavigation } from '@/pages/search/url/search-navigation';

import { useBlackLabApi } from '@/shared/api';
import { useDebugSystem } from '@/shared/debug/debug';
import { useI18n } from '@/shared/i18n';

import QueryForm from '@/pages/search/form/QueryForm.vue';
import QuerySummary from '@/pages/search/results/QuerySummary.vue';
import Results from '@/pages/search/results/Results.vue';

const { containerClass } = useLayout();
const pageBootstrap = usePageBootstrap();
const corpus = useCorpus().value;
const customizations = useCustomizations();
const submitted = createSubmittedSearch();
const pageSize = useLocalStorage('cf/pageSize', defaults.pageSize);
const results = new ResultsState({ corpus, submitted: submitted.current, withSpans: customizations.searchWithSpans, debug: useDebugSystem().debug }, pageSize);
const history = new QueryHistory(corpus);
const { runtime } = createSearchFormSystem({ corpus, customizations, tagset: useCorpusContextLoader().value?.tagset, blacklabApi: useBlackLabApi(), translate: useI18n() });
const form = createSearchFormSession({
	customizationsReady: useCustomizationsReady(),
	beforeStateLoaded: () => runHooks('beforeStateLoaded'),
	results,
	runtime,
	submitted,
});
provide(resultsStateKey, results);
provide(queryHistoryKey, history);
provide(
	resultContextSizeKey,
	computed(() => results.settings.context ?? DEFAULT_RESULT_CONTEXT_SIZE),
);

const { summary, loading, submissionError } = form;
const { parameters: activeSearchParameters } = results;
const resultsVisible = computed(() => results.selectedViewName != null);
onMounted(pageBootstrap.markScriptsReady);

const stopNavigation = createSearchNavigation(useRouter(), {
	corpus: corpus.id,
	search: submitted,
	results,
	onResultsUrl(url) {
		const { pattern, filter } = summary.value;
		history.addEntry({ url, displayValues: { pattern: pattern ?? '', filters: filter ?? '' } });
	},
});
onScopeDispose(stopNavigation);

function initialize() {
	submitted.reset();
	results.reset();
}
onScopeDispose(installLegacyStoreGlobals(createLegacySearchStoreGlobals(results, form, initialize)));

if (import.meta.env.DEV) {
	const inspected = inject(inspectedSearchKey, null);
	if (inspected) {
		inspected.value = { results, history };
		onScopeDispose(() => {
			inspected.value = undefined;
		});
	}
}
</script>
