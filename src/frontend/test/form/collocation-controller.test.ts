// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import type { CqlAttributeData } from '@/features/cql-query-builder/model';
import type { CollocationPatternState, CollocateState, FormRuntime } from '@/features/form';

import { createSearchFormFixture, readSearchFormState, type SearchFormFixture } from './search-form-fixture';

const form = ids.collocationsForm();
const field = ids.collocationsField;
let fixture: SearchFormFixture;
let runtime: FormRuntime;
let keyword: CollocationPatternState;
let collocate: CollocateState;

beforeEach(() => {
	fixture = createSearchFormFixture();
	runtime = fixture.createRuntime();
	keyword = runtime.state.state.value[field('keyword')] as CollocationPatternState;
	collocate = runtime.state.state.value[field('collocate')] as CollocateState;
});
afterEach(() => fixture.scope.stop());

describe('collocation controllers', () => {
	test('summarizes the keyword, unrestricted collocates and proximity defaults', () => {
		keyword.mode = 'expert';
		keyword.expert = ' [word="ship"] ';
		const result = runtime.compile(form);
		expect(result.params).toMatchObject({ patt: '[word="ship"]', annotation: 'word', sensitive: false, context: 5, colltype: 'proximity' });
		expect(result.summaries).toEqual([
			{ label: 'collocations.keywordPattern', value: '[word="ship"]', summaryType: ['patt'] },
			{ label: 'collocations.collocates', value: 'collocations.anyCollocate', summaryType: ['collpatt'] },
			{ label: 'collocations.context', value: 'L5/R5', summaryType: ['context'] },
			{ label: 'collocations.annotation', value: 'word', summaryType: ['annotation'] },
		]);
		collocate.enabled = true;
		collocate.pattern.mode = 'expert';
		collocate.pattern.expert = ' [lemma="boat"] ';
		expect(runtime.compileSummary(form).summaries).toContainEqual({ label: 'collocations.collocatePattern', value: '[lemma="boat"]', summaryType: ['collpatt'] });
	});

	test('persists only the active keyword and enabled collocate while retaining drafts in the live editor', () => {
		keyword.simple.fieldState = { value: 'water', caseSensitive: false };
		(keyword.advanced.tokens[0].rootAttributeGroup.entries[0] as CqlAttributeData).values = ['ship'];
		keyword.expert = '[word="boat"]';
		collocate.pattern.mode = 'expert';
		collocate.pattern.expert = '[word="sea"]';
		for (const [mode, expected] of [
			['simple', 'word=water'],
			['advanced', 'a:word=ship'],
			['expert', 'e:[word="boat"]'],
		] as const) {
			keyword.mode = mode;
			const { encoded, params } = runtime.compile(form);
			expect(encoded).toEqual({ 'f.form': form, 'f.coll:keyword': expected });
			const restored = readSearchFormState(runtime, encoded);
			expect(restored.issues).toEqual([]);
			expect(restored.state[field('collocate')]).toMatchObject({ enabled: false, pattern: { expert: '' } });
			const reopened = fixture.createRuntime();
			reopened.state.replaceState(restored);
			expect(reopened.compile(form)).toMatchObject({ params, encoded });
		}
		collocate.enabled = true;
		const { encoded, params } = runtime.compile(form);
		expect(encoded['f.coll:collocate']).toBe('e:[word="sea"]');
		runtime.state.replaceState(readSearchFormState(runtime, encoded));
		expect(runtime.compile(form).params).toEqual(params);
	});

	test('uses the selected annotation controller for simple drafts and rejects unavailable annotations', () => {
		keyword.simple = { annotationId: 'pos', fieldState: ['NOU', 'VRB'] };
		const { params, encoded } = runtime.compile(form);
		expect(params.patt).toContain('pos=');
		const restored = readSearchFormState(runtime, { ...encoded, 'f.coll:collocate': 'missing=value' });
		expect(restored.state[field('keyword')]).toMatchObject({ simple: keyword.simple });
		expect(restored.issues.map(issue => issue.message)).toEqual([expect.stringContaining("Cannot restore collocation annotation 'missing'")]);
	});

	test('isolates malformed drafts and unavailable annotations from valid fields', () => {
		const restored = readSearchFormState(runtime, { 'f.form': form, 'f.coll:keyword': 'invalid', 'f.coll:annotation': 'removed', 'f.coll:context': '0:4', 'f.coll:sensitive': '1' });
		expect(restored.state[field('keyword')]).toMatchObject({ mode: 'simple', expert: '' });
		expect(restored.state[field('annotation')]).toBe('word');
		expect(restored.issues.map(issue => issue.message)).toEqual([
			expect.stringContaining('Expected a key and value.'),
			expect.stringContaining("Cannot restore collocation grouping annotation 'removed'"),
		]);
		runtime.state.replaceState(restored);
		expect(runtime.compile(form).params).toMatchObject({ context: '0:4', sensitive: true });
	});

	test.each([
		{ before: -1, after: 5 },
		{ before: 3.5, after: 5 },
		{ before: Number.MAX_SAFE_INTEGER + 1, after: 5 },
		{ before: 0, after: 0 },
	])('prevents submission for invalid context $before:$after', window => {
		keyword.mode = 'expert';
		keyword.expert = '[word="ship"]';
		runtime.state.state.value[field('context')] = window;
		const result = runtime.compile(form);
		expect(result.params).not.toHaveProperty('patt');
		expect(result.params).not.toHaveProperty('context');
		expect(result.issues).toContainEqual({ severity: 'error', message: 'Invalid collocation context window.' });
	});
});
