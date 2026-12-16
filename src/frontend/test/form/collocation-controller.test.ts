// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import type { CollocationPatternState, FormRuntime } from '@/features/form';
import { restoreSubmittedForm } from '@/pages/search/model/submitted-search';

import { createSearchFormFixture, readSearchFormState, type SearchFormFixture } from './search-form-fixture';

const form = ids.collocationsForm();
const field = ids.collocationsField;
let fixture: SearchFormFixture;
let runtime: FormRuntime;
let keyword: CollocationPatternState;
let collocate: CollocationPatternState;

beforeEach(() => {
	fixture = createSearchFormFixture();
	runtime = fixture.createRuntime();
	keyword = runtime.state.state.value[field('keyword')] as CollocationPatternState;
	collocate = runtime.state.state.value[field('collocate')] as CollocationPatternState;
});
afterEach(() => fixture.scope.stop());

describe('collocation controllers', () => {
	test('summarizes the keyword, unrestricted collocates and proximity defaults', () => {
		keyword.mode = 'expert';
		keyword.expert = ' [word="ship"] ';
		const result = runtime.compile(form);
		expect(result.params).toMatchObject({ patt: '[word="ship"]', group: 'hit:word:i', context: 5, colltype: 'proximity', scorertype: 'coll-dice' });
		expect(result.summaries).toEqual([
			{ label: 'collocations.keywordPattern', value: '[word="ship"]', summaryType: ['patt'] },
			{ label: 'collocations.collocates', value: 'collocations.anyCollocate', summaryType: ['collpatt'] },
			{ label: 'collocations.annotation', value: 'word', summaryType: ['group'] },
			{ label: 'collocations.context', value: 'L5/R5', summaryType: ['context'] },
		]);
		collocate.mode = 'expert';
		collocate.expert = ' [lemma="boat"] ';
		expect(runtime.draft(form).summaries).toContainEqual({ label: 'collocations.collocatePattern', value: '[lemma="boat"]', summaryType: ['collpatt'] });
	});

	test('persists only the active editors and combines Extended annotations across groups', () => {
		keyword.simple.fieldState = { value: 'water', caseSensitive: false };
		keyword.extended = { lemma: { value: 'ship', caseSensitive: true }, pos: ['NOU', 'VRB'] };
		keyword.expert = '[word="boat"]';
		collocate.mode = 'extended';
		collocate.extended = { pos: ['NOU'], word: { value: 'sea', caseSensitive: false } };
		collocate.expert = '[word="other"]';
		for (const [mode, patt] of [
			['simple', '[word="water"]'],
			['extended', '[lemma="(?-i)ship" & pos="NOU|VRB"]'],
			['expert', keyword.expert],
		] as const) {
			keyword.mode = mode;
			const result = runtime.compile(form);
			expect(result.params).toMatchObject({ patt, collpatt: '[word="sea" & pos=l"NOU"]' });
			const restored = restoreSubmittedForm(runtime, result).state;
			expect(restored.issues).toEqual([]);
			expect(restored.rawOverrides).toEqual({});
			expect(restored.state[field('keyword')]).toMatchObject({ mode });
			expect(restored.state[field('collocate')]).toMatchObject({ mode: 'extended', extended: collocate.extended, expert: '' });
			const reopened = fixture.createRuntime();
			reopened.state.replaceState(restored);
			expect(reopened.compile(form).params).toEqual(result.params);
		}
		collocate.mode = 'expert';
		expect(runtime.compile(form).params).toMatchObject({ patt: keyword.expert, collpatt: collocate.expert });
	});

	test('omits empty collocate restrictions in every mode', () => {
		keyword.mode = 'expert';
		keyword.expert = '[]';
		collocate.simple.fieldState = { value: '   ', caseSensitive: true };
		collocate.extended = { lemma: { value: ' ', caseSensitive: true }, pos: [] };
		collocate.expert = '   ';
		for (const mode of ['simple', 'extended', 'expert'] as const) {
			collocate.mode = mode;
			const result = runtime.compile(form);
			expect(result.issues).toEqual([]);
			expect(result.params).not.toHaveProperty('collpatt');
			expect(result.encoded).not.toHaveProperty(['f.coll:collocate']);
		}
	});

	test('uses the selected annotation controller for simple drafts and rejects unavailable annotations', () => {
		keyword.simple = { annotationId: 'pos', fieldState: ['NOU', 'VRB'] };
		const { params, encoded } = runtime.compile(form);
		expect(params.patt).toContain('pos=');
		const restored = readSearchFormState(runtime, { ...encoded, 'f.coll:collocate': 'missing=value' });
		expect(restored.state[field('keyword')]).toMatchObject({ simple: keyword.simple });
		expect(restored.issues.map(issue => issue.message)).toEqual([expect.stringContaining("Cannot restore collocation annotation 'missing'")]);
	});

	test('validates only the active editor and preserves unavailable selections behind a raw override', () => {
		keyword.mode = 'expert';
		keyword.expert = '[]';
		collocate.extended = { pos: ['missing'] };
		expect(runtime.draft(form).issues).toEqual([]);
		collocate.mode = 'extended';
		const issue = { fieldId: field('collocate'), severity: 'error', message: 'queryForm.unavailable' };
		expect(runtime.draft(form).issues).toEqual([issue]);
		runtime.state.rawOverrides.value = { collpatt: '[]' };
		const snapshot = runtime.compile(form);
		expect(snapshot.issues).toEqual([]);
		expect(snapshot.params).toMatchObject({ collpatt: '[]' });
		runtime.state.replaceState(restoreSubmittedForm(runtime, snapshot).state);
		runtime.clearRawOverride('collpatt');
		expect(runtime.draft(form).issues).toEqual([issue]);
	});

	test('restores a canonical query into the expert editors without redundant field state', () => {
		const patterns = { patt: '[lemma="ship"]', collpatt: '[pos="N.*"]' };
		const restored = readSearchFormState(runtime, { colltype: 'proximity', ...patterns, context: '03:03' });
		expect(restored.uiState[ids.root()]).toBe(ids.collocationsSection());
		expect(restored.state[field('keyword')]).toMatchObject({ mode: 'expert', expert: patterns.patt });
		expect(restored.state[field('collocate')]).toMatchObject({ mode: 'expert', expert: patterns.collpatt });
		expect(restored.state[field('context')]).toEqual({ before: 3, after: 3 });
		expect(restored.rawOverrides).toEqual({});
		runtime.state.replaceState(restored);
		const result = runtime.compile(form);
		expect(result.params).toMatchObject({ ...patterns, colltype: 'proximity', context: 3 });
		expect(result.encoded).toEqual({ 'f.form': form });
	});

	test('restores missing editor state alongside an explicit simple draft, even with a stale form selector', () => {
		const state = readSearchFormState(runtime, { 'f.form': ids.searchForm('expert'), 'f.coll:keyword': 'word=ship', colltype: 'proximity', patt: '[word="ship"]', collpatt: '[]', context: '5' });
		expect(state.uiState[ids.root()]).toBe(ids.collocationsSection());
		expect(state.state[field('keyword')]).toMatchObject({ mode: 'simple', simple: { fieldState: { value: 'ship' } } });
		expect(state.state[field('collocate')]).toMatchObject({ mode: 'expert', expert: '[]' });
		expect(state.rawOverrides).toEqual({});
	});

	test.each([
		{ draft: 'invalid', error: 'Expected a key and value.' },
		{ draft: ['word=ship', 'word=boat'], error: 'multiple URL values' },
	])('isolates an invalid keyword draft ($error) and preserves the submitted pattern', ({ draft, error }) => {
		const restored = readSearchFormState(runtime, { colltype: 'proximity', 'f.coll:keyword': draft, patt: '[]', context: '0:4', group: 'hit:lemma' });
		expect(restored.state[field('keyword')]).toMatchObject({ mode: 'simple', expert: '' });
		expect(restored.issues.map(issue => issue.message)).toEqual([expect.stringContaining(error)]);
		expect(restored.rawOverrides).toEqual({ patt: '[]' });
		runtime.state.replaceState(restored);
		expect(runtime.compile(form).params).toMatchObject({ patt: '[]', context: '0:4', group: 'hit:lemma' });
	});

	test.each(['s', '0'])('keeps context %s outside the token window editor', context => {
		const restored = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context });
		expect(restored.rawOverrides).toEqual({ context: context === 's' ? 's' : 0 });
		runtime.state.replaceState(restored);
		expect(runtime.compile(form).params).toMatchObject({ patt: '[]', context: restored.rawOverrides.context });
	});

	test.each([
		['hit:lemma', true],
		['hit:lemma:s', true],
		['hit:lemma:i', false],
	] as const)('restores %s as editable grouping', (group, sensitive) => {
		const restored = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context: '5', group });
		expect(restored.rawOverrides).toEqual({});
		expect(restored.state[field('group')]).toEqual({ annotation: 'lemma', sensitive });
		runtime.state.replaceState(restored);
		const result = runtime.compile(form);
		expect(result.params.group).toBe(sensitive ? 'hit:lemma' : 'hit:lemma:i');
		expect(result.summaries).toContainEqual({ label: 'collocations.annotation', value: sensitive ? 'lemma (collocations.sensitive)' : 'lemma', summaryType: ['group'] });
	});

	test.each(['hit:lemma:i,hit:pos:s', 'hit:lemma:ci', 'hit:missing:s', 'hit:other%lemma:s'])('preserves %s until the raw grouping is cleared', group => {
		const restored = readSearchFormState(runtime, { colltype: 'proximity', patt: '[]', context: '5', group });
		expect(restored.rawOverrides).toEqual({ group });
		runtime.state.replaceState(restored);
		expect(runtime.compile(form).params.group).toBe(group);
		runtime.clearRawOverride('group');
		expect(runtime.compile(form).params.group).toBe('hit:word:i');
	});

	test('keeps the editor drafts behind overrides across resubmission and reload', () => {
		const restored = readSearchFormState(runtime, {
			colltype: 'proximity',
			patt: '[]',
			group: 'hit:lemma:i',
			context: 's',
			'f.coll:keyword': 'e:[word="ship"]',
			'f.coll:group': 'hit:word:i',
			'f.coll:context': '4:3',
		});
		runtime.state.replaceState(restored);
		const submitted = runtime.compile(form);
		runtime.state.replaceState(restoreSubmittedForm(runtime, submitted).state);
		expect(runtime.state.rawOverrides.value).toEqual({ patt: '[]', group: 'hit:lemma:i', context: 's' });
		for (const key of ['patt', 'group', 'context']) runtime.clearRawOverride(key);
		expect(runtime.compile(form).params).toMatchObject({ patt: '[word="ship"]', group: 'hit:word:i', context: '4:3' });
	});

	test.each([
		{ before: -1, after: 5 },
		{ before: 3.5, after: 5 },
		{ before: Number.MAX_SAFE_INTEGER + 1, after: 5 },
	])('omits invalid context $before:$after from the query and summary', window => {
		keyword.mode = 'expert';
		keyword.expert = '[word="ship"]';
		runtime.state.state.value[field('context')] = window;
		const result = runtime.compile(form);
		expect(result.params.patt).toBe(keyword.expert);
		expect(result.params).not.toHaveProperty('context');
		expect(result.summaries.some(entry => entry.summaryType.includes('context'))).toBe(false);
		expect(result.issues).toEqual([{ fieldId: field('context'), severity: 'error', message: 'queryForm.invalidDistance' }]);
		expect(result.encoded['f.coll:context']).toBe(`${window.before}:${window.after}`);
		expect(restoreSubmittedForm(runtime, result).state.state[field('context')]).toEqual(window);
	});
});
