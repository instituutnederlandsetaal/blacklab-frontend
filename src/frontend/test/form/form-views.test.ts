// @vitest-environment jsdom

import { mount } from '@vue/test-utils';
import { describe, expect, test, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref, shallowRef } from 'vue';

import { createSearchTarget, filterTextController, parallelSourceController, type SummaryTotalsState } from '@/features/form';
import { provideFormSystemRuntime, provideParentForm } from '@/features/form/model/form-runtime-injection';

import { createTestBuilder, createTestRuntime, TestTextField, testTextController } from './helpers';

import { filter } from '@/shared/blacklab-query/nodes';

import SelectField from '@/features/form/fields/generic/SelectField.vue';
import TextField from '@/features/form/fields/generic/TextField.vue';
import ContainerRenderer from '@/features/form/ui/ContainerRenderer.vue';
import HeadingView from '@/features/form/views/HeadingView.vue';
import SummaryView from '@/features/form/views/SummaryView.vue';

function mountSummary() {
	const builder = createTestBuilder();
	const author = builder.newField('author', { ...filterTextController, outputs: ['filter', 'patt'] }, TextField, { metadataFieldId: 'author', displayName: 'Author', groupId: 'Bibliographic' });
	const source = builder.newField('source', parallelSourceController, SelectField, {
		displayName: 'Source',
		persistKey: 'source',
		options: ['contents__en', 'contents__nl'],
		defaultSource: 'contents__en',
	});
	builder.newForm('search', ContainerRenderer, {}).addChildren(author, source);
	const runtime = createTestRuntime(builder);
	const totals = ref<SummaryTotalsState>({ status: 'loading' });
	const update = vi.fn();
	const dispose = vi.fn();
	const Host = defineComponent({
		setup() {
			provideFormSystemRuntime(shallowRef(runtime));
			provideParentForm(ref('search'));
			return () => h(SummaryView, { createTotals: () => ({ state: totals, update, dispose }) });
		},
	});
	return { runtime, totals, update, dispose, wrapper: mount(Host) };
}

describe('heading view', () => {
	test('heading renders deferred text and its help link', async () => {
		const title = ref('Search');
		const wrapper = mount(HeadingView, {
			props: {
				title: () => title.value,
				description: 'Choose a query.',
				help: { href: 'https://example.com/help', title: 'Learn more' },
			},
		});
		expect(wrapper.get('h3').text()).toContain('Search');
		expect(wrapper.get('p').text()).toBe('Choose a query.');
		expect(wrapper.get('h3 a').attributes()).toMatchObject({ href: 'https://example.com/help', 'aria-label': 'Learn more', rel: 'noopener noreferrer', target: '_blank' });
		title.value = 'Zoeken';
		await nextTick();
		expect(wrapper.get('h3').text()).toContain('Zoeken');
	});
});

test('filter overview tracks filter and source changes independently of pattern edits', () => {
	const builder = createTestBuilder();
	const target = createSearchTarget({ targetView: 'hits', defaultSearchfield: 'contents' });
	const word = builder.newField('word', testTextController, TestTextField, { annotationId: 'word', displayName: 'Word' });
	const author = builder.newField('author', filterTextController, TextField, { metadataFieldId: 'author', displayName: 'Author' });
	const tabs = builder.newContainer('tabs', ContainerRenderer, { combine: 'or' }).addChildren(author);
	tabs.prependChild(word, {
		outputWhenActive: emit => {
			emit('filter', filter('kind', 'literal', 'book')!);
			emit('searchfield', 'contents__en');
		},
	});
	builder.newForm('search', ContainerRenderer, { target }).addChildren(tabs);
	const runtime = createTestRuntime(builder);
	const overview = computed(() => runtime.filterOverview('search'));
	const initial = overview.value;
	expect(initial.params).toEqual({ filter: 'kind:(book)', searchfield: 'contents__en' });

	runtime.state.state.value.word = { value: 'ship' };
	runtime.state.rawOverrides.value.patt = '[]';
	expect(overview.value).toBe(initial);

	runtime.state.state.value.author = { value: 'Austen' };
	expect(overview.value.params.filter).toBe('(author:(Austen) OR kind:(book))');
	runtime.state.uiState.value.tabs = author.id;
	expect(overview.value.params).toEqual({ filter: 'author:(Austen)', searchfield: 'contents' });
	runtime.state.rawOverrides.value = { filter: 'kind:(novel)', searchfield: 'contents__nl' };
	expect(overview.value.params).toEqual({ filter: 'kind:(novel)', searchfield: 'contents__nl' });
	expect(overview.value.summaries).toEqual([]);
	runtime.clearRawOverride('filter');
	expect(overview.value.summaries).toMatchObject([{ value: 'Austen' }]);
});

describe('summary view component contract', () => {
	test('renders only summaries affecting the filter parameter', async () => {
		const { runtime, wrapper } = mountSummary();
		runtime.state.state.value.author = { value: 'Austen' };
		await nextTick();
		expect(wrapper.text()).toContain('Author (Bibliographic): Austen');
		expect(wrapper.text()).not.toContain('Source');
	});

	test('passes filter and searchfield changes to its totals controller and disposes it on unmount', async () => {
		const { runtime, update, dispose, wrapper } = mountSummary();
		expect(update).toHaveBeenLastCalledWith({ filter: undefined, searchfield: 'contents__en' });
		runtime.state.state.value.author = { value: 'Austen' };
		await nextTick();
		expect(update).toHaveBeenLastCalledWith({ filter: 'author:(Austen)', searchfield: 'contents__en' });
		runtime.state.state.value.source = 'contents__nl';
		await nextTick();
		expect(update).toHaveBeenLastCalledWith({ filter: 'author:(Austen)', searchfield: 'contents__nl' });
		runtime.state.state.value.author = { value: '' };
		await nextTick();
		expect(update).toHaveBeenLastCalledWith({ filter: undefined, searchfield: 'contents__nl' });
		wrapper.unmount();
		expect(dispose).toHaveBeenCalledOnce();
	});

	test('renders loading, loaded totals with percentages, and errors', async () => {
		const { totals, wrapper } = mountSummary();
		expect(wrapper.text()).toContain('filterOverview.calculating');
		totals.value = { status: 'loaded', documents: 25, tokens: 400, totalDocuments: 100, totalTokens: 1000 };
		await nextTick();
		expect(wrapper.findAll('.numbers').map(node => node.text())).toEqual(['25 400', '(25%) (40%)']);
		totals.value = { status: 'error', message: 'Count failed' };
		await nextTick();
		expect(wrapper.text()).toContain('filterOverview.error: Count failed');
	});
});
