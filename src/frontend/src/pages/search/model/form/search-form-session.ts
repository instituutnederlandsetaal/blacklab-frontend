import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

import type { CompiledFormResult, FormRuntime } from '@/features/form';
import { isFormError } from '@/features/form/model/types/form-output';
import { initialViewState, type ResultsState } from '@/pages/search/model/results/results-state';
import { createSearchSummary } from '@/pages/search/model/search-summary';
import { restoreSubmittedForm, type SubmittedSearchState } from '@/pages/search/model/submitted-search';

import { collocationRequest } from '@/shared/blacklab-query/collocation-request';
import { debugLog } from '@/shared/debug/debug';

export type SearchFormActions = {
	submit: (snapshot: CompiledFormResult) => CompiledFormResult;
	reset: () => void;
};

type Dependencies = {
	customizationsReady: MaybeRefOrGetter<boolean>;
	beforeStateLoaded: () => Promise<unknown>;
	runtime: Readonly<Ref<FormRuntime | null>>;
	submitted: SubmittedSearchState;
	results: ResultsState;
};

export function createSearchFormSession({ customizationsReady, beforeStateLoaded, runtime, submitted, results }: Dependencies) {
	const draftSource = computed(() => {
		const search = submitted.current.value;
		return search && runtime.value ? { search, form: runtime.value } : null;
	});
	const restoredForm = computed(() => draftSource.value && restoreSubmittedForm(draftSource.value.form, draftSource.value.search));
	const appliedSource = shallowRef<typeof draftSource.value>(null);
	const loading = computed(() => !toValue(customizationsReady) || (draftSource.value !== null && appliedSource.value !== draftSource.value));
	const submissionError = shallowRef<string>();
	let setup: Promise<unknown> | undefined;

	function submit(snapshot: CompiledFormResult) {
		const { params, targetView, resultPreset } = snapshot;
		// The legacy API also accepts snapshots constructed outside the form runtime.
		submissionError.value = snapshot.issues.find(isFormError)?.message ?? (params.colltype && collocationRequest(params).error);
		if (submissionError.value) return snapshot;
		const name = params.colltype !== undefined ? 'hits' : (targetView ?? (params.patt ? 'hits' : 'docs'));
		results.resetRanges();
		results.selectView(name);
		const view = results.view(name);
		if (params.colltype !== undefined) {
			view.setGroupBy([]);
			view.setCollocationScorer(params.scorertype ?? initialViewState.collocationScorer);
			view.state.sort = params.sort === undefined ? 'score' : params.sort;
		} else {
			if (submitted.current.value?.params.colltype) results.view('hits').state.sort = null;
			// groupBy clears sort, so save the current sort when the form omitted it.
			const { group, sort = view.state.sort } = params;
			if (group !== undefined) view.setGroupBy(group ? group.split(',') : []);
			view.state.sort = sort;
		}
		if (resultPreset !== undefined) view.state.groupDisplayMode = resultPreset;
		submitted.replace(snapshot);
		// This snapshot came from the live draft. Keep its unsaved fields and tab selections.
		appliedSource.value = draftSource.value;
		return snapshot;
	}

	function reset() {
		submissionError.value = undefined;
		submitted.reset();
		results.selectView(null);
		results.resetAllViews();
	}

	const stop = watch(
		[draftSource, () => toValue(customizationsReady)],
		async ([target, ready], _, onCleanup) => {
			const params = target?.search.params;
			submissionError.value = params?.colltype && results.selectedViewName ? collocationRequest(params).error : undefined;
			if (!target) {
				appliedSource.value = null;
				return;
			}
			if (!ready || target === appliedSource.value) return;

			let active = true;
			onCleanup(() => (active = false));
			setup ??= Promise.resolve()
				.then(beforeStateLoaded)
				.catch(error => console.error('beforeStateLoaded hook failed', error));
			await setup;
			if (!active || target !== draftSource.value || !toValue(customizationsReady)) return;
			try {
				const restored = restoredForm.value!;
				target.form.state.replaceState(restored.state);
				if (restored.state.issues.length) debugLog('form', 'Search form restoration issues', restored.state.issues);
			} catch (error) {
				console.error('Failed to restore search form', error);
			}
			appliedSource.value = target;
		},
		{ flush: 'post', immediate: true },
	);
	return {
		submissionError,
		summary: createSearchSummary(submitted.current, restoredForm),
		submit,
		reset,
		loading,
		stop,
	};
}
