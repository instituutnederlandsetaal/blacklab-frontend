// @vitest-environment jsdom

import { beforeEach, afterEach, expect, test } from 'vitest';

import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import { restoreSubmittedForm } from '@/pages/search/bindings/search-form-binding';
import { readSearchQuery } from '@/pages/search/url/search-query';

import { createSearchFormFixture, type SearchFormFixture } from '../form/search-form-fixture';

let fixture: SearchFormFixture;
beforeEach(() => {
	fixture = createSearchFormFixture();
});
afterEach(() => fixture.scope.stop());

const frequency = '{"form":"explore","exploreMode":"frequency"}';
const simple = '{"form":"search","patternMode":"simple"}';

test('a v4 Frequency link keeps the result group and restores its editable annotation', () => {
	const runtime = fixture.createRuntime();
	const { submitted, view } = readSearchQuery({ patt: '[]', group: 'hit:lemma:s', interface: frequency }, 20);
	expect(view.groupBy).toEqual(['hit:lemma:s']);
	runtime.state.replaceState(restoreSubmittedForm(runtime, submitted).state);
	expect(runtime.state.uiState.value[ids.exploreFormsContainer()]).toBe(ids.exploreForm('frequency'));
	expect(runtime.state.state.value[ids.exploreFrequencyAnnotation()]).toBe('lemma');
	expect(runtime.compile(ids.exploreForm('frequency')).params).toEqual({ patt: '[]', group: 'hit:lemma' });
});

test('a v4 Simple link restores an editable word without a raw pattern override', () => {
	const runtime = fixture.createRuntime();
	const { submitted } = readSearchQuery({ query: '[word="de"]', field: 'contents', interface: simple }, 20);
	expect(submitted.params).toEqual({ patt: '[word="de"]', searchfield: 'contents' });
	runtime.state.replaceState(restoreSubmittedForm(runtime, submitted).state);
	expect(runtime.state.uiState.value[ids.searchFormsContainer()]).toBe(ids.searchForm('simple'));
	expect(runtime.compile(ids.searchForm('simple')).params).toEqual({ patt: '[word="de"]' });
	runtime.state.state.value[ids.queryField('simple')] = { value: 'het', caseSensitive: false };
	expect(runtime.compile(ids.searchForm('simple')).params).toEqual({ patt: '[word="het"]' });
});

test.each([
	{ patt: '[word="d.*"]', interface: simple },
	{ patt: '[lemma="de"]', interface: simple },
	{ patt: '[]', group: 'hit:lemma:i', interface: frequency },
	{ patt: '[]', group: 'hit:unavailable:s', interface: frequency },
])('falls back to Expert for a v4 draft the current form cannot express', query => {
	const runtime = fixture.createRuntime();
	const { submitted } = readSearchQuery(query, 20);
	runtime.state.replaceState(restoreSubmittedForm(runtime, submitted).state);
	expect(runtime.state.uiState.value[ids.searchFormsContainer()]).toBe(ids.searchForm('expert'));
	expect(runtime.compile(ids.searchForm('expert')).params.patt).toBe(query.patt);
});

test.each([{ 'f.form': ids.searchForm('expert'), 'f.cql': '[]' }, { 'f.word': 'de' }])('a v4 interface hint leaves explicit scoped form state and its history label intact', form => {
	const { submitted, exploreMode } = readSearchQuery({ ...form, patt: '[]', group: 'hit:lemma:s', interface: frequency }, 20);
	expect(submitted.form).toEqual(form);
	expect(exploreMode).toBeUndefined();
});
