// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test } from 'vitest';

import * as UIStore from '@/app/legacy-stores/ui-store';
import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import { restoreSubmittedForm, submittedSearchFromResult } from '@/pages/search/model/submitted-search';
import { readSearchQuery, writeSearchQuery } from '@/pages/search/url/search-query';

import { createCorpus, createSearchFormFixture, readSearchFormState, type SearchFormFixture } from './search-form-fixture';

const field = ids.collocationsField;
let fixture: SearchFormFixture;

beforeEach(() => {
	fixture = createSearchFormFixture();
});
afterEach(() => fixture.scope.stop());

test('restores a BlackLab collocation link in both Expert editors and preserves document scope on resubmission', () => {
	const corpus = createCorpus();
	corpus.relations = { relations: {}, spans: { s: { count: 1 } } };
	const within = UIStore.getState().search.shared.within;
	within.elements = [
		{ value: '', label: 'Document', title: null },
		{ value: 's', label: 'Sentence', title: null },
	];
	within.sentenceElement = 's';
	const runtime = fixture.createRuntime(corpus);
	const patterns = { patt: '[lemma="ship"]', collpatt: '[pos="N.*"]' };
	const { submitted, global } = readSearchQuery({ colltype: 'proximity', context: '2:4', ...patterns }, 20);
	const { state, submittedResult } = restoreSubmittedForm(runtime, submitted);

	expect(state.uiState[ids.root()]).toBe(ids.collocationsSection());
	expect(submittedResult?.formId).toBe(ids.collocationsForm());
	expect(state.state[field('keyword')]).toMatchObject({ mode: 'expert', expert: patterns.patt });
	expect(state.state[field('collocate')]).toMatchObject({ enabled: true, pattern: { mode: 'expert', expert: patterns.collpatt } });
	expect(state.state[field('within')]).toMatchObject({ element: null });
	expect(state.rawOverrides).toEqual({});

	runtime.state.replaceState(state);
	const result = runtime.compile(ids.collocationsForm());
	expect(result.params).toMatchObject({ ...patterns, colltype: 'proximity', context: '2:4' });
	expect(result.params).not.toHaveProperty('within');
	const query = writeSearchQuery({ submitted: submittedSearchFromResult(result), global });
	expect(Object.keys(query).filter(key => key.startsWith('f.coll:'))).toEqual([]);
});

test('keeps an explicit simple keyword draft while restoring only the missing collocate editor from BCQL', () => {
	const runtime = fixture.createRuntime();
	const state = readSearchFormState(runtime, {
		'f.form': ids.collocationsForm(),
		'f.coll:keyword': 'word=ship',
		patt: '[word="ship"]',
		collpatt: '[lemma="sea"]',
		context: '5',
		colltype: 'proximity',
	});
	expect(state.state[field('keyword')]).toMatchObject({ mode: 'simple', simple: { annotationId: 'word', fieldState: { value: 'ship' } } });
	expect(state.state[field('collocate')]).toMatchObject({ enabled: true, pattern: { mode: 'expert', expert: '[lemma="sea"]' } });
	expect(state.rawOverrides).toEqual({});
});

test('restores a symmetric window into editable distances', () => {
	const runtime = fixture.createRuntime();
	const state = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context: '03:03' });
	expect(state.rawOverrides).toEqual({});
	expect(state.state[field('context')]).toEqual({ before: 3, after: 3 });
});

test.each(['s', '0', undefined])('preserves context %s outside the token window editor', context => {
	const runtime = fixture.createRuntime();
	const state = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context });
	expect(state.issues).toEqual([]);
	expect(state.rawOverrides).toEqual({ context: context === 's' ? 's' : 0 });
	runtime.state.replaceState(state);
	expect(runtime.compile(ids.collocationsForm()).params).toMatchObject({ patt: '[]', context: state.rawOverrides.context });
});

test('a tag context conflicts with a separate within restriction', () => {
	const runtime = fixture.createRuntime();
	const state = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context: 's', within: 'p' });
	runtime.state.replaceState(state);
	expect(runtime.compile(ids.collocationsForm()).issues).toContainEqual(expect.objectContaining({ blocking: true, message: expect.stringContaining('tag context') }));
});

test('a stale ordinary form selector cannot change the operation on resubmission', () => {
	const runtime = fixture.createRuntime();
	const state = readSearchFormState(runtime, { 'f.form': ids.searchForm('expert'), colltype: 'proximity', patt: '[]', context: '5' });
	expect(state.uiState[ids.root()]).toBe(ids.collocationsSection());
	runtime.state.replaceState(state);
	expect(runtime.compile(ids.collocationsForm()).params).toMatchObject({ colltype: 'proximity', patt: '[]' });
});
