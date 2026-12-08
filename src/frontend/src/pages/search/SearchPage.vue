<template>
	<SearchContent />
</template>

<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core';
import { computed, inject, onScopeDispose, provide } from 'vue';
import { useRouter } from 'vue-router';

import { usePageBootstrap } from '@/app/router/page-bootstrap';
import { useCustomizations } from '@/customization-api/internal/internal-api';
import { inspectedSearchKey } from '@/devtools/inspected-search';
import { useCorpus, useCorpusContextLoader } from '@/features/corpus/corpus-context';
import { runHooks } from '@/interop/hooks';
import { createLegacySearchStoreGlobals } from '@/interop/legacy-store-adapters/search';
import { installLegacyStoreGlobals } from '@/interop/window-globals';
import { createSearchFormBinding, searchFormBindingKey } from '@/pages/search/bindings/search-form-binding';
import { QueryHistory, queryHistoryKey } from '@/pages/search/history/query-history-store';
import { createSearchFormSystem, searchFormSystemKey } from '@/pages/search/model/form/search-form-system';
import { DEFAULT_RESULT_CONTEXT_SIZE, resultContextSizeKey } from '@/pages/search/model/results/result-context-size-injection';
import { ResultsState, defaults, resultsStateKey } from '@/pages/search/model/results/results-state';
import { searchSummaryKey } from '@/pages/search/model/search-summary';
import { createSubmittedSearch } from '@/pages/search/model/submitted-search';
import { createSearchNavigation } from '@/pages/search/url/search-navigation';

import { useBlackLabApi } from '@/shared/api';
import { useDebugSystem } from '@/shared/debug/debug';
import { useI18n } from '@/shared/i18n';

import SearchContent from './SearchContent.vue';

const corpus = useCorpus().value;
const customizations = useCustomizations();
const submitted = createSubmittedSearch();
const pageSize = useLocalStorage('cf/pageSize', defaults.pageSize);
const results = new ResultsState({ corpus, submitted: submitted.current, withSpans: customizations.searchWithSpans, debug: useDebugSystem().debug }, pageSize);
const history = new QueryHistory(corpus);
const { runtime } = createSearchFormSystem({ corpus, customizations, tagset: useCorpusContextLoader().value?.tagset, blacklabApi: useBlackLabApi(), translate: useI18n() });
const form = createSearchFormBinding({
	customizationsReady: usePageBootstrap().customizationsReady,
	beforeStateLoaded: () => runHooks('beforeStateLoaded'),
	results,
	runtime,
	submitted,
});
provide(resultsStateKey, results);
provide(queryHistoryKey, history);
provide(searchFormSystemKey, runtime);
provide(searchFormBindingKey, form);
provide(searchSummaryKey, form.summary);
provide(
	resultContextSizeKey,
	computed(() => results.settings.context ?? DEFAULT_RESULT_CONTEXT_SIZE),
);

const stopNavigation = createSearchNavigation(useRouter(), {
	corpus: corpus.id,
	search: submitted,
	results,
	onResultsUrl(url) {
		const { pattern, filter } = form.summary.value;
		history.actions.addEntry({ url, displayValues: { pattern: pattern ?? '', filters: filter ?? '' } });
	},
});
onScopeDispose(stopNavigation);

function initialize() {
	submitted.reset();
	results.reset();
	history.reload();
}
onScopeDispose(installLegacyStoreGlobals(createLegacySearchStoreGlobals(results, form, initialize, history)));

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
