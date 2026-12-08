// @vitest-environment jsdom

import { createTestResultsState } from '@test/mocks/results-state';
import { shallowMount } from '@vue/test-utils';
import { expect, test, vi } from 'vitest';
import { defineComponent, nextTick, onMounted, watch } from 'vue';

import { createPageBootstrapContext } from '@/app/router/page-bootstrap';
import { createLayout } from '@/app/shell/layout';
import { resultsStateKey } from '@/pages/search/model/results/results-state';

import SearchContent from '@/pages/search/SearchContent.vue';

test('enables search page scripts only after its DOM is mounted', () => {
	const pageBootstrap = createPageBootstrapContext();
	pageBootstrap.changePage({ name: 'article', customScriptTiming: 'after-page-bootstrap' }, false);
	pageBootstrap.markScriptsReady();
	pageBootstrap.changePage({ name: 'search', customScriptTiming: 'after-page-bootstrap' }, false);

	let formMounted = false;
	const QueryForm = defineComponent({
		setup() {
			onMounted(() => (formMounted = true));
		},
		template: '<div data-test="query-form" />',
	});
	const markScriptsReady = vi.spyOn(pageBootstrap, 'markScriptsReady');
	markScriptsReady.mockImplementation(() => {
		expect(formMounted).toBe(true);
		markScriptsReady.mockRestore();
		pageBootstrap.markScriptsReady();
	});

	const wrapper = shallowMount(SearchContent, {
		global: {
			plugins: [pageBootstrap],
			provide: { [resultsStateKey]: createTestResultsState() },
			stubs: { Debug: true, QueryForm, QuerySummary: true, Results: true },
		},
	});

	expect(wrapper.find('[data-test="query-form"]').exists()).toBe(true);
	expect(pageBootstrap.scriptsReady.value).toBe(true);
	wrapper.unmount();
});

test('does not retrigger scripts for an already-ready search page', () => {
	const pageBootstrap = createPageBootstrapContext();
	pageBootstrap.changePage({ name: 'search', customScriptTiming: 'after-page-bootstrap' }, false);
	pageBootstrap.markScriptsReady();
	const readinessChanges = vi.fn();
	const stop = watch(pageBootstrap.scriptsReady, readinessChanges, { flush: 'sync' });

	const wrapper = shallowMount(SearchContent, {
		global: {
			plugins: [pageBootstrap],
			provide: { [resultsStateKey]: createTestResultsState() },
			stubs: { Debug: true, QueryForm: true, QuerySummary: true, Results: true },
		},
	});

	expect(pageBootstrap.scriptsReady.value).toBe(true);
	expect(readinessChanges).not.toHaveBeenCalled();
	stop();
	wrapper.unmount();
});

test('shows results whenever the store selects a result view', async () => {
	const layout = createLayout();
	const results = createTestResultsState();
	results.selectView('hits');
	const wrapper = shallowMount(SearchContent, {
		global: {
			plugins: [createPageBootstrapContext(), layout],
			provide: { [resultsStateKey]: results },
			stubs: { Debug: true, QueryForm: true, QuerySummary: true, Results: true },
		},
	});
	expect(wrapper.findComponent({ name: 'QuerySummary' }).exists()).toBe(true);
	results.selectView(null);
	await nextTick();
	expect(wrapper.findComponent({ name: 'QuerySummary' }).exists()).toBe(false);
	layout.wideView.value = true;
	results.selectView('docs');
	await nextTick();
	expect(wrapper.get('#summary').classes()).toContain('container-fluid');
	layout.wideView.value = false;
	await nextTick();
	expect(wrapper.get('#summary').classes()).toContain('container');
	wrapper.unmount();
});
