import { describe, expect, test } from 'vitest';

import { createDefaultCqlQueryBuilderData, getQueryBuilderStateFromParsedQuery, isCqlAttributeData, queryBuilderStateToPattern } from '@/features/cql-query-builder/model';

import { parseFixturesV4 } from './blacklab-4-parse-fixtures';
import { parseFixtures } from './blacklab-parse-fixtures';

import type { BCQLTextPatternStruct } from '@/shared/blacklab-query/bcql-json-ast';
import { interpretBcqlJson } from '@/shared/blacklab-query/bcql-json-interpreter';
import { compileCql } from '@/shared/blacklab-query/compile';

const interpretFixture = (json: unknown) => interpretBcqlJson(json as BCQLTextPatternStruct, 'word');

describe('interpretBcqlJson', () => {
	test('uses the current default annotation for the same unqualified expression', () => {
		const json: BCQLTextPatternStruct = { type: 'regex', bcqlFragment: '"water"', value: 'water' };

		for (const name of ['word', 'lemma']) {
			expect(interpretBcqlJson(json, name)[0].tokens?.[0].expression).toEqual({ type: 'condition', name, operator: '=', value: 'water' });
		}
	});

	test('preserves an optional repeated wildcard and maps a standalone quantifier to the checkbox', () => {
		const query = '[]{2,}? [word=".*"]?';
		const parsed = interpretFixture({
			type: 'sequence',
			bcqlFragment: query,
			clauses: [
				{ type: 'repeat', bcqlFragment: '[]{2,}?', min: 0, max: 1, clause: { type: 'anytoken', bcqlFragment: '[]{2,}', min: 2 } },
				{ type: 'repeat', bcqlFragment: '[word=".*"]?', min: 0, max: 1, clause: parseFixtures.simple.parsed.json },
			],
		});
		const state = getQueryBuilderStateFromParsedQuery(parsed).query;
		expect(state.tokens.map(token => token.properties)).toMatchObject([
			{ minRepeats: 2, maxRepeats: null, optional: true },
			{ minRepeats: 1, maxRepeats: 1, optional: true },
		]);
		const pattern = queryBuilderStateToPattern(state);
		expect(pattern && compileCql(pattern)).toBe(query);
	});

	test('rejects a parse response with a missing repetition minimum', () => {
		expect(() => interpretFixture({ type: 'anytoken', bcqlFragment: '[]{,3}', max: 3 })).toThrow('Invalid token repetition bounds');
	});

	test('interprets a parallel relation', () => {
		const parsed = interpretFixture(parseFixtures.parallel.parsed.json);
		expect(parsed.map(result => [result.query, result.targetVersion, result.relationType])).toEqual([
			['[word = "water"]', undefined, undefined],
			['[word = "water"]', 'en', 'align'],
		]);
	});

	describe.each([
		{ version: '4', fixtures: parseFixturesV4 },
		{ version: '5', fixtures: parseFixtures },
	])('BlackLab $version', ({ fixtures }) => {
		test('rejects a non-parallel root relation', () => {
			expect(() => interpretFixture(fixtures.root.parsed.json)).toThrow('Cannot interpret non-parallel relmatch queries in the frontend');
		});

		test('rejects sentence boundaries with attributes that the query builder cannot represent', () => {
			expect(() => interpretFixture(fixtures.sentence_attributes.parsed.json)).toThrow('Unsupported tags attribute or capture');
		});

		test.each([
			{ comparator: 'startsWith', values: ['a', 'b'], regex: 'a.*|b.*', yes: ['apple', 'boat'], no: ['crab', 'tab'], response: fixtures.alternative_0 },
			{ comparator: 'endsWith', values: ['a', 'b'], regex: '.*a|.*b', yes: ['ba', 'ab'], no: ['apple', 'boat'], response: fixtures.alternative_1 },
			{ comparator: 'startsWith', values: ['a|b'], regex: '(a|b).*', yes: ['apple', 'boat'], no: ['crab'], response: fixtures.alternative_2 },
			{ comparator: 'endsWith', values: ['a\\|b', '(c|d)'], regex: '.*a\\|b|.*(c|d)', yes: ['xa|b', 'xc', 'xd'], no: ['ax', 'ex'], response: fixtures.alternative_3 },
		] as const)('generates and restores $comparator alternatives', ({ comparator, values, regex, yes, no, response }) => {
			const state = createDefaultCqlQueryBuilderData('word');
			const attribute = state.tokens[0].rootAttributeGroup.entries[0];
			if (!isCqlAttributeData(attribute)) throw new Error('Expected an attribute');
			attribute.comparator = comparator;
			attribute.values = [...values];
			attribute.caseSensitive = true;
			const pattern = queryBuilderStateToPattern(state);
			const expected = `[word="(?-i)${regex}"]`;
			expect(pattern && compileCql(pattern)).toBe(expected);
			for (const value of yes) expect(new RegExp(`^(?:${regex})$`).test(value)).toBe(true);
			for (const value of no) expect(new RegExp(`^(?:${regex})$`).test(value)).toBe(false);

			expect(response.params.patt).toBe(expected);
			const parsed = interpretFixture(response.parsed.json);
			const restored = getQueryBuilderStateFromParsedQuery(parsed).query;
			const restoredAttribute = restored.tokens[0].rootAttributeGroup.entries[0];
			if (!isCqlAttributeData(restoredAttribute)) throw new Error('Expected an attribute');
			expect(restoredAttribute.comparator).toBe(comparator);
			const restoredPattern = queryBuilderStateToPattern(restored);
			expect(restoredPattern && compileCql(restoredPattern)).toBe(expected);
		});

		test.each([
			['.*a|b', fixtures.mixed_0],
			['a|b.*', fixtures.mixed_1],
			['a\\.*', fixtures.mixed_2],
			['.*', fixtures.mixed_3],
			['.*a|.*', fixtures.mixed_4],
			['a|', fixtures.mixed_5],
			['.*a|', fixtures.mixed_6],
		])('preserves mixed or escaped wildcard regex %s', (regex, response) => {
			const parsed = interpretFixture(response.parsed.json);
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const attribute = state.tokens[0].rootAttributeGroup.entries[0];
			if (!isCqlAttributeData(attribute)) throw new Error('Expected an attribute');
			expect(attribute.comparator).toBe('=');
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe(`[word="${regex}"]`);
		});

		test('keeps repeated tokens after joining a sentence boundary', () => {
			const parsed = interpretFixture(fixtures.sentence_repeat.parsed.json);
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe('<s> [word="water"]{1,2} [word="fire"]');
		});

		test('preserves sensitivity, negation, and open repetitions when converting to the query builder', () => {
			const parsed = interpretFixture(fixtures.sensitive_negation.parsed.json);
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe('[word="(?-i)water.*"]{1,} [word!="fire"]');
		});

		test('interprets a simple word expression', () => {
			const response = fixtures.simple;

			expect(interpretFixture(response.parsed.json)).toEqual([
				{
					query: response.parsed.json.bcqlFragment,
					tokens: [
						{
							expression: {
								type: 'condition',
								name: 'word',
								operator: '=',
								value: '.*',
							},
							optional: false,
						},
					],
				},
			]);
		});
	});
});
