import { createMockTranslate } from '@test/mocks/i18n';
import { describe, expect, test } from 'vitest';
import { computed, shallowRef } from 'vue';

import { ContainerRenderer, filterTextController, FormBuilder, FormRuntime, TextField, type SummaryEntry } from '@/features/form';
import { createSearchSummary, summarizeForm } from '@/pages/search/model/search-summary';
import { restoreSubmittedForm } from '@/pages/search/model/submitted-search';
import type { SubmittedSearch } from '@/pages/search/model/submitted-search';

function form(displayName = 'Author') {
	const builder = new FormBuilder({ corpus: { indexId: 'test', textDirection: 'ltr', isParallelCorpus: false }, translate: createMockTranslate() });
	builder.newForm('search', ContainerRenderer, {}).addChildren(builder.newField('author', filterTextController, TextField, { displayName, metadataFieldId: 'author' }));
	return new FormRuntime(builder);
}

describe('submitted search summary', () => {
	test('displays the submitted query while the draft changes, then updates on submission', () => {
		const submitted = shallowRef<SubmittedSearch>({ params: { filter: 'author:(saved)' }, encoded: { 'f.form': 'search', 'f.author': 'saved' } });
		const runtime = form();
		const restored = computed(() => restoreSubmittedForm(runtime, submitted.value!));
		const summary = createSearchSummary(submitted, restored);
		expect(summary.value.filter).toBe('Author: saved');
		runtime.state.replaceState(restored.value!.state);
		runtime.state.state.value.author = { value: 'draft', caseSensitive: false };
		expect(summary.value.filter).toBe('Author: saved');

		submitted.value = { params: { filter: 'author:(next)' }, encoded: { 'f.form': 'search', 'f.author': 'next' } };
		expect(summary.value.filter).toBe('Author: next');
	});

	test('restores persisted fields alongside a submitted pattern the form cannot represent', () => {
		const submitted: SubmittedSearch = {
			params: { patt: '[word="water"]', filter: 'author:(saved)' },
			encoded: { 'f.form': 'search', 'f.author': 'saved' },
		};
		const runtime = form();
		const restored = computed(() => restoreSubmittedForm(runtime, submitted));
		const summary = createSearchSummary(submitted, restored);
		expect(summary.value).toEqual({ pattern: '[word="water"]', filter: 'Author: saved' });
		runtime.state.replaceState(restored.value!.state);
		expect(runtime.compile('search').params).toMatchObject({ patt: '[word="water"]', filter: 'author:(saved)' });
	});

	test('falls back to submitted text without a runtime and uses the available form labels', () => {
		const runtime = shallowRef<FormRuntime | null>(null);
		const submitted: SubmittedSearch = { params: { patt: '[]', filter: 'author:(saved)' }, encoded: { 'f.form': 'search', 'f.author': 'saved' } };
		const restored = computed(() => runtime.value && restoreSubmittedForm(runtime.value, submitted));
		const summary = createSearchSummary(submitted, restored);
		expect(summary.value).toEqual({ pattern: '[]', filter: 'author:(saved)' });
		runtime.value = form();
		expect(summary.value.filter).toBe('Author: saved');
		runtime.value = form('Writer');
		expect(summary.value.filter).toBe('Writer: saved');
	});
});

const mixedSummaries: SummaryEntry[] = [
	{ label: 'Frontend only', summaryType: [], value: 'frontend' },
	{ label: 'Pattern only', summaryType: ['patt'], value: 'pattern' },
	{ label: 'Filter only', summaryType: ['filter'], value: 'filter' },
	{ label: 'Multi-type', summaryType: ['patt', 'filter'], value: 'shared' },
];

describe('new-form query summary selectors', () => {
	test('selects summaries by their normalized output types', () => {
		const summary = summarizeForm(mixedSummaries, false);

		expect(summary.pattern).toBe('Pattern only: pattern, Multi-type: shared');
		expect(summary.filter).toBe('Filter only: filter, Multi-type: shared');
		expect(summarizeForm(mixedSummaries, false, { filter: 'year:1900' }).filter).toBe('year:1900');
	});

	test('combines the researcher-facing collocation settings', () => {
		const summaries: SummaryEntry[] = [
			{ label: 'Word', summaryType: ['patt'], value: 'ship' },
			{ label: 'Collocate', summaryType: ['collpatt'], value: 'Any collocate' },
			{ label: 'Window', summaryType: ['context'], value: 'L5/R5' },
			{ label: 'Annotation', summaryType: ['group'], value: 'word' },
			{ label: 'Documents', summaryType: ['filter'], value: 'year:1800-1900' },
		];
		const summary = summarizeForm(summaries, true);

		expect(summary.pattern).toBe('Word: ship · Collocate: Any collocate · Window: L5/R5 · Annotation: word');
		const raw = summarizeForm(summaries, true, { group: 'hit:lemma:i,hit:pos:s', context: 's' });
		expect(raw.pattern).toContain('Window: s · Annotation: hit:lemma:i,hit:pos:s');
		const withoutKeyword = summaries.filter(entry => !entry.summaryType.includes('patt'));
		expect(summarizeForm(withoutKeyword, true, { patt: '[lemma="boat"]', within: 'p' }).pattern).toContain('patt: [lemma="boat"] · Collocate: Any collocate · Window: L5/R5 · within: p');
	});
});
