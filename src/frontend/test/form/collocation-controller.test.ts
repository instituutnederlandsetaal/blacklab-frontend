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

	test('restores all pattern modes and the disabled collocate draft independently', () => {
		keyword.simple.fieldState = { value: 'water', caseSensitive: false };
		(keyword.advanced.tokens[0].rootAttributeGroup.entries[0] as CqlAttributeData).values = ['ship'];
		keyword.expert = '[word="boat"]';
		collocate.pattern.mode = 'expert';
		collocate.pattern.expert = '[word="sea"]';
		const { encoded } = runtime.compile(form);
		const restored = readSearchFormState(runtime, encoded);
		expect(restored.issues).toEqual([]);
		runtime.state.replaceState(restored);
		expect(runtime.compile(form).encoded).toEqual(encoded);
		expect(runtime.compile(form).params).not.toHaveProperty('collpatt');
		const state = runtime.state.state.value;
		(state[field('collocate')] as CollocateState).enabled = true;
		for (const [mode, expected] of [
			['simple', '[word="water"]'],
			['advanced', '[word="ship"]'],
			['expert', '[word="boat"]'],
		] as const) {
			(state[field('keyword')] as CollocationPatternState).mode = mode;
			expect(runtime.compile(form).params).toMatchObject({ patt: expected, collpatt: '[word="sea"]' });
		}
	});

	test('uses the selected annotation controller for simple drafts and rejects unavailable annotations', () => {
		keyword.simple = { annotationId: 'pos', fieldState: ['NOU', 'VRB'] };
		const { params, encoded } = runtime.compile(form);
		expect(params.patt).toContain('pos=');
		const restored = readSearchFormState(runtime, { ...encoded, 'f.coll:collocate': 'on=1;p={s={missing}}' });
		expect(restored.state[field('keyword')]).toMatchObject({ simple: keyword.simple });
		expect(restored.issues.map(issue => issue.message)).toEqual([expect.stringContaining("Cannot restore collocation annotation 'missing'")]);
	});

	test('isolates malformed drafts and unavailable annotations from valid fields', () => {
		const restored = readSearchFormState(runtime, { 'f.form': form, 'f.coll:keyword': 'm=invalid', 'f.coll:annotation': 'removed', 'f.coll:context': 'b=0;a=4', 'f.coll:sensitive': '1' });
		expect(restored.state[field('keyword')]).toMatchObject({ mode: 'simple', expert: '' });
		expect(restored.state[field('annotation')]).toBe('word');
		expect(restored.issues.map(issue => issue.message)).toEqual([
			expect.stringContaining("Cannot decode unmapped value 'invalid'"),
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
