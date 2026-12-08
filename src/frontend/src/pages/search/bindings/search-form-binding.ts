import { computed, shallowRef, toValue, watch, type App, type MaybeRefOrGetter, type Ref } from 'vue';

import { restoreForm, type CompiledFormResult, type FormOverrides, type FormRuntime } from '@/features/form';
import type { ResultsState } from '@/pages/search/model/results/results-state';
import { createSearchSummary } from '@/pages/search/model/search-summary';
import type { SubmittedSearch, SubmittedSearchState } from '@/pages/search/model/submitted-search';
import type { Corpus } from '@/types/apptypes';

import { debugLog } from '@/shared/debug/debug';
import createAppInjection from '@/shared/vue/injection';

export type SearchFormActions = {
	submit: (snapshot: CompiledFormResult) => CompiledFormResult;
	reset: () => void;
};

const [, provideSearchFormBinding, useSearchFormBinding] = createAppInjection<SearchFormActions & { loading: Readonly<Ref<boolean>> }>('search-form-binding');

type Dependencies = {
	customizationsReady: MaybeRefOrGetter<boolean>;
	beforeStateLoaded: () => Promise<unknown>;
	corpus: MaybeRefOrGetter<Corpus | undefined>;
	runtime: Readonly<Ref<FormRuntime | null>>;
	submitted: SubmittedSearchState;
	results: ResultsState;
};

export function createSearchFormBinding({ customizationsReady, beforeStateLoaded, corpus, runtime, submitted, results }: Dependencies) {
	const draftSource = computed(() => {
		const search = submitted.current.value;
		const index = toValue(corpus);
		return search && index && runtime.value ? { search, index, form: runtime.value } : null;
	});
	const restoredForm = computed(() => draftSource.value && restoreSubmittedForm(draftSource.value.form, draftSource.value.search));
	const appliedSource = shallowRef<typeof draftSource.value>(null);
	const loading = computed(() => draftSource.value !== null && appliedSource.value !== draftSource.value);
	const setupHooks = new WeakMap<Corpus, Promise<unknown>>();

	function submit(snapshot: CompiledFormResult) {
		const { params, targetView, resultPreset } = snapshot;
		const name = params.colltype !== undefined ? 'hits' : (targetView ?? (params.patt ? 'hits' : 'docs'));
		results.resetRanges();
		results.selectView(name);
		const view = results.view(name);
		if (params.colltype !== undefined) {
			view.setGroupBy([]);
			view.setCollocationScorer(params.scorertype);
			view.state.sort = params.sort ?? 'score';
		} else {
			// groupBy clears sort, so save the current sort when the form omitted it.
			const sort = Object.hasOwn(params, 'sort') ? (params.sort ?? null) : view.state.sort;
			if (Object.hasOwn(params, 'group')) view.setGroupBy(params.group ? params.group.split(',') : []);
			view.state.sort = sort;
		}
		if (resultPreset !== undefined) view.state.groupDisplayMode = resultPreset;
		submitted.replace(submittedSearchFromResult(snapshot));
		// This snapshot came from the live draft. Keep its unsaved fields and tab selections.
		appliedSource.value = draftSource.value;
		return snapshot;
	}

	function reset() {
		submitted.reset();
		results.selectView(null);
		results.resetAllViews();
	}

	const stop = watch(
		[draftSource, () => toValue(customizationsReady)],
		async ([target, ready], _, onCleanup) => {
			if (!target) {
				appliedSource.value = null;
				return;
			}
			if (!ready || target === appliedSource.value) return;

			let active = true;
			onCleanup(() => (active = false));
			let setup = setupHooks.get(target.index);
			if (!setup) {
				setup = Promise.resolve()
					.then(beforeStateLoaded)
					.catch(error => console.error('beforeStateLoaded hook failed', error));
				setupHooks.set(target.index, setup);
			}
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
		summary: createSearchSummary(submitted.current, restoredForm),
		submit,
		reset,
		loading,
		stop,
		install(app: App) {
			provideSearchFormBinding(app, { submit, reset, loading });
			app.onUnmount(stop);
		},
	};
}

/** Restore the editable form from the submitted snapshot. Result controls stay in their stores. */
export function restoreSubmittedForm(runtime: FormRuntime, submitted: SubmittedSearch) {
	const { withspans, pattgapdata: _gap, ...params } = submitted.params;
	const overrides: FormOverrides = params;
	if (withspans) overrides.withspans = true;
	if (runtime.definition.context.corpus.isParallelCorpus === false) delete overrides.searchfield;
	return restoreForm(runtime.definition, submitted.form, overrides);
}

/** Grouping, sorting, and scoring belong to result views. */
export function submittedSearchFromResult(result: CompiledFormResult): SubmittedSearch {
	const { group: _group, sort: _sort, scorertype: _scorer, ...params } = result.params;
	return { params, form: result.encoded };
}

export { useSearchFormBinding };
