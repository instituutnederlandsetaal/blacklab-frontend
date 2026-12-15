// @vitest-environment jsdom

import { createMockApi } from '@test/mocks/api';
import { createMockCorpusContext } from '@test/mocks/corpus';
import { createMockTranslate } from '@test/mocks/i18n';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';

import { searchFormIds } from '@/customization-api/shared/form/ids';
import type { CompiledFormResult } from '@/features/form';
import { createSearchFormSession } from '@/pages/search/model/form/search-form-session';
import { ResultsState, resultsStateKey } from '@/pages/search/model/results/results-state';
import { submittedSearchFromResult } from '@/pages/search/model/submitted-search';
import { createSubmittedSearch } from '@/pages/search/model/submitted-search';

import { createCorpus, createSearchFormFixture, selectRenderedForm } from './search-form-fixture';

import { CancelableRequest } from '@/shared/http/request';

import QueryForm from '@/pages/search/form/QueryForm.vue';

function mountSearchForm({ corpus = createCorpus(), api = createMockApi(), beforeStateLoaded = async () => {} } = {}) {
	const fixture = createSearchFormFixture();
	const system = fixture.createSystem({ corpus, blacklabApi: api.blacklabApi, translate: createMockTranslate() });
	const submitted = createSubmittedSearch();
	const results = new ResultsState({ corpus, submitted: submitted.current, withSpans: () => null, debug: false }, ref(20));
	const customizationsReady = ref(true);
	const binding = createSearchFormSession({ customizationsReady, beforeStateLoaded, submitted, results, runtime: system.runtime });
	const wrapper = mount(
		defineComponent(() => () => h(QueryForm, { runtime: system.runtime.value, loading: binding.loading.value, onSubmit: binding.submit, onReset: binding.reset })),
		{
			global: {
				provide: { [resultsStateKey]: results },
				plugins: [api, createMockCorpusContext({ corpus })],
			},
		},
	);
	onTestFinished(() => {
		binding.stop();
		fixture.scope.stop();
	});
	return { wrapper, runtime: system.runtime.value!, submitted: submitted.current, results, customizationsReady, submission: submitted, submissionError: binding.submissionError };
}

describe('search form submission', () => {
	test('reports an invalid collocation submission until a valid search replaces it', async () => {
		const { runtime, wrapper, submitted, submissionError } = mountSearchForm();
		runtime.state.uiState.value[searchFormIds.root()] = searchFormIds.collocationsSection();
		await nextTick();
		const form = wrapper.get('form');
		await form.trigger('submit');
		expect(submissionError.value).toBe('collocations.keywordRequired');

		await form.get('.blf-collocation-simple-control input[type="text"]').setValue('ship');
		runtime.state.rawOverrides.value = { context: '1:2:3' };
		await form.trigger('submit');
		expect(submissionError.value).toBe('collocations.invalidContext');
		expect(submitted.value).toBeUndefined();

		await wrapper.get('.blf-raw-override button').trigger('click');
		await form.trigger('submit');
		expect(submissionError.value).toBeUndefined();
		expect(submitted.value?.params.patt).toBe('[word="ship"]');
	});

	test('allows the user to cancel Explore on a large subcorpus', async () => {
		const corpus = createCorpus();
		corpus.tokenCount = 10_000_000;
		const { wrapper, runtime, submitted } = mountSearchForm({ corpus });
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		onTestFinished(() => confirm.mockRestore());
		selectRenderedForm(runtime, searchFormIds.exploreForm('corpora'));
		await nextTick();
		await wrapper.get('form').trigger('submit');
		expect(confirm).toHaveBeenCalledOnce();
		expect(submitted.value).toBeUndefined();
		runtime.state.rawOverrides.value.filter = 'author:Austen';
		await nextTick();
		confirm.mockReturnValue(true);
		await wrapper.get('form').trigger('submit');
		expect(submitted.value?.form['f.form']).toBe(searchFormIds.exploreForm('corpora'));
		// Keep the last known size available while the new filter is being debounced.
		confirm.mockClear();
		await wrapper.get('form').trigger('submit');
		expect(confirm).toHaveBeenCalledOnce();
	});

	test('counts the submitted filter and cancels the request when the form unmounts', async () => {
		vi.useFakeTimers();
		onTestFinished(() => {
			vi.useRealTimers();
		});
		const cancel = vi.fn();
		const api = createMockApi({ blacklab: { getDocs: () => new CancelableRequest(new Promise<never>(() => {}), cancel) } });
		const { wrapper, runtime, results } = mountSearchForm({ api });
		runtime.state.rawOverrides.value.filter = 'author:Austen';
		await nextTick();
		await vi.runOnlyPendingTimersAsync();
		expect(api.blacklabApi.getDocs).not.toHaveBeenCalled();

		await wrapper.get('form').trigger('submit');
		await vi.runOnlyPendingTimersAsync();
		expect(api.blacklabApi.getDocs).toHaveBeenCalledWith('test-corpus', expect.objectContaining({ filter: 'author:Austen' }));
		results.setPageSize(50);
		await nextTick();
		await vi.runOnlyPendingTimersAsync();
		expect(api.blacklabApi.getDocs).toHaveBeenCalledOnce();
		expect(cancel).not.toHaveBeenCalled();
		wrapper.unmount();
		expect(cancel).toHaveBeenCalledOnce();
	});

	test('keeps form controls inert while scripts load and restores the latest submitted search after their hook settles', async () => {
		const gate = Promise.withResolvers<void>();
		const beforeStateLoaded = vi.fn(() => gate.promise);
		const { wrapper, customizationsReady, submission } = mountSearchForm({ beforeStateLoaded });
		const formRoot = wrapper.get('.blf-form-system');
		const loadWord = (word: string) => submission.replace({ form: { 'f.form': searchFormIds.searchForm('simple'), 'f.word': word }, params: {} });
		customizationsReady.value = false;
		loadWord('first');
		await flushPromises();
		expect(beforeStateLoaded).not.toHaveBeenCalled();
		expect(formRoot.attributes()).toHaveProperty('inert');

		customizationsReady.value = true;
		await flushPromises();
		expect(beforeStateLoaded).toHaveBeenCalledOnce();
		expect(formRoot.attributes()).toHaveProperty('inert');

		loadWord('second');
		gate.resolve();
		await flushPromises();
		expect(wrapper.get('input[type="text"]').element).toHaveProperty('value', 'second');
		expect(formRoot.attributes()).not.toHaveProperty('inert');
	});

	test('submits user input through QueryForm and keeps the running query independent of later edits', async () => {
		const { wrapper, submitted, results } = mountSearchForm();
		const input = wrapper.get('input[type="text"]');
		await input.setValue('water');
		await wrapper.get('form').trigger('submit');
		expect(results.selectedViewName).toBe('hits');
		expect(submitted.value?.params.patt).toBe('[word="water"]');
		expect(submitted.value?.form['f.form']).toBe(searchFormIds.searchForm('simple'));
		const snapshot = structuredClone(submitted.value);
		await input.setValue('ship');
		expect(submitted.value).toEqual(snapshot);
		await wrapper.get('form').trigger('submit');
		expect(submitted.value?.params.patt).toBe('[word="ship"]');
		await wrapper.get('form').trigger('reset');
		expect(submitted.value).toBeUndefined();
		expect(results.selectedViewName).toBeNull();
	});
});

test('submitted search snapshots copy parameters and repeated form values', () => {
	const result: CompiledFormResult = {
		formId: 'search.simple',
		encoded: { 'f.form': 'search.simple', 'f.tags': ['first', 'second'] },
		params: { patt: '[word="submitted"]' },
		issues: [],
		summaries: [],
	};
	const submitted = createSubmittedSearch();
	submitted.replace(submittedSearchFromResult(result));
	result.params.patt = '[word="edited"]';
	(result.encoded['f.tags'] as string[]).push('third');
	result.encoded['f.form'] = 'edited';
	expect(submitted.current.value).toEqual({ params: { patt: '[word="submitted"]' }, form: { 'f.form': 'search.simple', 'f.tags': ['first', 'second'] } });
});
