// @vitest-environment jsdom

import { createMockApi, resolvedRequest } from '@test/mocks/api';
import { createMockI18n } from '@test/mocks/i18n';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, onTestFinished, test } from 'vitest';
import { computed, defineComponent, effectScope, h, onMounted, watch, type PropType } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';

import * as FilterStore from '@/app/legacy-stores/filter-store';
import * as TagsetStore from '@/app/legacy-stores/tagset-store';
import * as UIStore from '@/app/legacy-stores/ui-store';
import { createPageBootstrapContext } from '@/app/router/page-bootstrap';
import { createLayout } from '@/app/shell/layout';
import { createCustomizations } from '@/customization-api/internal/internal-api';
import { createCustomizationRegistry } from '@/customization-api/registry';
import { searchFormIds } from '@/customization-api/shared/form/ids';
import { createCorpusContext, defaultConfig } from '@/features/corpus/corpus-context';
import type { FormRuntime } from '@/features/form';
import { customizationsReadyKey } from '@/interop/page-customization-setup';
import { installCommonStoreGlobals } from '@/interop/window-globals';
import { useQueryHistory } from '@/pages/search/history/query-history-store';
import { useResultsState } from '@/pages/search/model/results/results-state';

import { createCorpus } from '../form/search-form-fixture';

import { createDebugSystem } from '@/shared/debug/debug';

import CorpusRouteLayout from '@/pages/corpus/CorpusRouteLayout.vue';
import History from '@/pages/search/history/History.vue';
import SearchPage from '@/pages/search/SearchPage.vue';

async function setup(initialUrl: string, configure = () => {}) {
	const api = createMockApi({
		blacklab: {
			getCorpus: id => resolvedRequest({ ...createCorpus(), id }),
		},
		frontend: { getConfig: defaultConfig, getTagset: undefined },
	});
	const router = createRouter({
		history: createMemoryHistory('/frontend'),
		routes: [
			{
				path: '/:corpus',
				component: CorpusRouteLayout,
				children: [
					{ name: 'search', path: 'search/:results?', component: SearchPage },
					{ name: 'article', path: 'docs/:docId', component: { render: () => h('div') } },
				],
			},
		],
	});
	await router.push(initialUrl);
	const scope = effectScope();
	onTestFinished(() => scope.stop());
	const corpusState = scope.run(() => {
		const corpus = createCorpusContext(
			api.blacklabApi,
			api.frontendApi,
			computed(() => String(router.currentRoute.value.params.corpus)),
		);
		corpus.beforePublish(context => {
			UIStore.init(context);
			FilterStore.init(context);
			TagsetStore.init(context);
		});
		return corpus;
	})!;
	await flushPromises();
	expect(corpusState.contextLoader.isLoaded()).toBe(true);
	const registry = createCustomizationRegistry(corpusState.corpus);
	const customizations = createCustomizations(registry, corpusState.corpus, UIStore.getState, UIStore.actions.results.shared.concordanceAnnotationId);
	installCommonStoreGlobals(corpusState.corpus, registry);
	const commonStores = Reflect.get(globalThis, 'vuexModules');
	configure();
	const bootstrap = createPageBootstrapContext();
	const layout = createLayout();
	const scriptsReadyAtFormMount: boolean[] = [];
	const probe = defineComponent({
		props: { runtime: { type: Object as PropType<FormRuntime | null>, required: true } },
		setup() {
			onMounted(() => scriptsReadyAtFormMount.push(bootstrap.scriptsReady.value));
			return { results: useResultsState(), history: useQueryHistory() };
		},
		render() {
			return h(History, { runtime: this.runtime });
		},
	});
	const wrapper = mount(RouterView, {
		global: {
			provide: { [customizationsReadyKey]: bootstrap.scriptsReady },
			plugins: [router, corpusState, customizations, bootstrap, layout, api, createDebugSystem({ enabledByDefault: false, visible: false }), createMockI18n()],
			stubs: { QueryForm: probe, Results: true, QuerySummary: true, Debug: true },
		},
	});
	onTestFinished(() => wrapper.unmount());
	await flushPromises();
	return { commonStores, bootstrap, layout, wrapper, router, scriptsReadyAtFormMount, page: () => wrapper.getComponent(probe).vm, dialog: () => wrapper.getComponent(History) };
}

describe('lazy search feature', () => {
	test('enables scripts after the form mounts and keeps them mounted across search navigation', async () => {
		const { router, bootstrap, scriptsReadyAtFormMount } = await setup('/test-corpus/search');
		expect(scriptsReadyAtFormMount).toEqual([false]);
		expect(bootstrap.scriptsReady.value).toBe(true);
		const changes: boolean[] = [];
		onTestFinished(watch(bootstrap.scriptsReady, ready => changes.push(ready), { flush: 'sync' }));
		await router.push('/test-corpus/search/docs?filter=author%3Asea');
		await flushPromises();
		expect(changes).toEqual([]);
		expect(scriptsReadyAtFormMount).toEqual([false]);
	});

	test('displays the results summary when a view is selected and follows the selected layout', async () => {
		const { router, layout, wrapper } = await setup('/test-corpus/search');
		expect(wrapper.find('#summary').exists()).toBe(false);
		await router.push('/test-corpus/search/hits?patt=water');
		await flushPromises();
		expect(wrapper.get('#summary').classes()).toContain('container');
		layout.wideView.value = true;
		await flushPromises();
		expect(wrapper.get('#summary').classes()).toContain('container-fluid');
		layout.wideView.value = false;
	});

	test('mounts a search with corpus configuration supplied from an earlier page', async () => {
		const { router, page } = await setup('/test-corpus/docs/document', () => {
			UIStore.actions.search.simple.searchAnnotationId('lemma');
			UIStore.actions.results.addResultView({ id: 'custom-view', title: 'Custom view', component: 'CustomResults', customInitialState: {} });
		});
		await router.push('/test-corpus/search/hits?patt=%5Bword%3D%22water%22%5D');
		await flushPromises();

		expect(page().results.parameters.value?.patt).toBe('[word="water"]');
		expect(page().results.selectedViewName).toBe('hits');
		expect(UIStore.getState().search.simple.searchAnnotationId).toBe('lemma');
		expect(UIStore.getState().results.customViews).toContainEqual({ id: 'custom-view', title: 'Custom view', component: 'CustomResults', customInitialState: {} });
	});

	test('releases the previous search on corpus changes and when leaving the search page', async () => {
		const { commonStores, router, page } = await setup('/test-corpus/search/hits?patt=first');
		const first = page().results;
		await router.push('/next-corpus/search/docs?filter=author%3Asea');
		await flushPromises();
		expect(page().results).not.toBe(first);
		expect(page().results.parameters.value).toMatchObject({ filter: 'author:sea' });
		first.selectView('docs');
		await flushPromises();
		expect(router.currentRoute.value.fullPath).toBe('/next-corpus/search/docs?filter=author%3Asea');

		await router.push('/next-corpus/docs/document');
		await flushPromises();
		expect(Reflect.get(globalThis, 'vuexModules')).toBe(commonStores);
	});

	test('replays the current saved search, restores its draft and closes the dialog', async () => {
		const path = `/test-corpus/search/hits?f.form=${searchFormIds.searchForm('simple')}&f.word=saved`;
		const { page, router, dialog } = await setup(path);
		const { history, runtime } = page();
		const field = searchFormIds.queryField('simple');
		runtime!.state.state.value[field] = { value: 'unsent', caseSensitive: false };
		history.actions.addEntry({ url: 'https://old.example/v4' + path.replace('saved', '%73aved') });
		await flushPromises();
		const button = dialog().get('tbody button');
		await button.trigger('click');
		await flushPromises();
		expect(dialog().emitted('close')).toHaveLength(1);
		expect(runtime!.state.state.value[field]).toMatchObject({ value: 'saved' });
		expect(router.currentRoute.value.fullPath).toBe(path);
	});

	test('imports current and foreign corpus links through the dialog without changing the active search', async () => {
		const activePath = '/test-corpus/search/hits?patt=%5Bword%3D%22sea%22%5D';
		const { page, router, dialog } = await setup(activePath);
		const group = 'span-attribute:speech:person';
		const urls = [
			{
				url: `https://example.test/test-corpus/search/hits?patt=%5Bword%3D%22ship%22%5D&f.form=${encodeURIComponent(searchFormIds.searchForm('simple'))}&f.word=ship&group=${group}`,
				cells: ['word: ship', '-', 'speech person'],
			},
			{
				url: `https://example.test/other/search/hits?query=%5Bword%3D%22water%22%5D&filter=author%3AAusten&group=${group}`,
				cells: ['[word="water"]', 'author:Austen', group],
			},
		];
		for (const { url, cells } of urls) {
			await dialog().get('.btn-open-import').trigger('click');
			await dialog().get('input[type="url"]').setValue(url);
			await dialog().get('form.history-table-import-url').trigger('submit');
			const row = dialog().get('tbody tr');
			expect(row.findAll('td.history-table-contain-text').map(cell => cell.text())).toEqual(cells);
		}
		expect(router.currentRoute.value.fullPath).toBe(activePath);
		expect(page().results.parameters.value?.patt).toBe('[word="sea"]');
	});
});
