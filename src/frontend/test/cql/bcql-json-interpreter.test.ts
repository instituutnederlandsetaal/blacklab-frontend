import { describe, expect, test, vi } from 'vitest';

import { createDefaultCqlQueryBuilderData, getQueryBuilderStateFromParsedQuery, isCqlAttributeData, queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import { compileCql } from '@/features/form/model/compile/query-artifact';

import { parseFixturesV4 } from './blacklab-4-parse-fixtures';
import { parseFixtures } from './blacklab-parse-fixtures';

import type { BlackLabApi } from '@/shared/api/lib/api-types';
import { parseBcql } from '@/shared/blacklab-helpers/cql/bcql-json-interpreter';

describe('parseBcql', () => {
	test('preserves an optional repeated wildcard and maps a standalone quantifier to the checkbox', async () => {
		const query = '[]{2,}? [word=".*"]?';
		const response = {
			parsed: {
				json: {
					type: 'sequence',
					bcqlFragment: query,
					clauses: [
						{ type: 'repeat', bcqlFragment: '[]{2,}?', min: 0, max: 1, clause: { type: 'anytoken', bcqlFragment: '[]{2,}', min: 2 } },
						{ type: 'repeat', bcqlFragment: '[word=".*"]?', min: 0, max: 1, clause: parseFixtures.simple.parsed.json },
					],
				},
			},
		};
		const blacklab = { getParsePattern: vi.fn().mockResolvedValue(response) } as unknown as BlackLabApi;

		const parsed = await parseBcql(blacklab, 'edges', query, 'word');
		const state = getQueryBuilderStateFromParsedQuery(parsed).query;
		expect(state.tokens.map(token => token.properties)).toMatchObject([
			{ minRepeats: 2, maxRepeats: null, optional: true },
			{ minRepeats: 1, maxRepeats: 1, optional: true },
		]);
		const pattern = queryBuilderStateToPattern(state);
		expect(pattern && compileCql(pattern)).toBe(query);
	});

	test('rejects a parse response with a missing repetition minimum', async () => {
		const response = { parsed: { json: { type: 'anytoken', bcqlFragment: '[]{,3}', max: 3 } } };
		const blacklab = { getParsePattern: vi.fn().mockResolvedValue(response) } as unknown as BlackLabApi;

		await expect(parseBcql(blacklab, 'edges', '[]{,3}', 'word')).rejects.toThrow('Invalid token repetition bounds');
	});

	test('interprets a parallel relation', async () => {
		const getParsePattern = vi.fn().mockResolvedValue(parseFixtures.parallel);
		const blacklab = { getParsePattern } as unknown as BlackLabApi;

		const parsed = await parseBcql(blacklab, 'edges', parseFixtures.parallel.params.patt, 'word');
		expect(parsed.map(result => [result.query, result.targetVersion, result.relationType])).toEqual([
			['[word = "water"]', undefined, undefined],
			['[word = "water"]', 'en', 'align'],
		]);
	});

	describe.each([
		{ version: '4', corpus: 'Gysseling', fixtures: parseFixturesV4 },
		{ version: '5', corpus: 'edges', fixtures: parseFixtures },
	])('BlackLab $version', ({ corpus, fixtures }) => {
		test('rejects a non-parallel root relation', async () => {
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(fixtures.root) } as unknown as BlackLabApi;
			await expect(parseBcql(blacklab, corpus, fixtures.root.params.patt, 'word')).rejects.toThrow('Cannot interpret non-parallel relmatch queries in the frontend');
		});

		test('rejects sentence boundaries with attributes that the query builder cannot represent', async () => {
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(fixtures.sentence_attributes) } as unknown as BlackLabApi;
			await expect(parseBcql(blacklab, corpus, fixtures.sentence_attributes.params.patt, 'word')).rejects.toThrow('Unsupported tags attribute or capture');
		});

		test.each([
			{ comparator: 'startsWith', values: ['a', 'b'], regex: 'a.*|b.*', yes: ['apple', 'boat'], no: ['crab', 'tab'], response: fixtures.alternative_0 },
			{ comparator: 'endsWith', values: ['a', 'b'], regex: '.*a|.*b', yes: ['ba', 'ab'], no: ['apple', 'boat'], response: fixtures.alternative_1 },
			{ comparator: 'startsWith', values: ['a|b'], regex: '(a|b).*', yes: ['apple', 'boat'], no: ['crab'], response: fixtures.alternative_2 },
			{ comparator: 'endsWith', values: ['a\\|b', '(c|d)'], regex: '.*a\\|b|.*(c|d)', yes: ['xa|b', 'xc', 'xd'], no: ['ax', 'ex'], response: fixtures.alternative_3 },
		] as const)('generates and restores $comparator alternatives', async ({ comparator, values, regex, yes, no, response }) => {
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
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(response) } as unknown as BlackLabApi;
			const parsed = await parseBcql(blacklab, corpus, expected, 'word');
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
		])('preserves mixed or escaped wildcard regex %s', async (regex, response) => {
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(response) } as unknown as BlackLabApi;
			const parsed = await parseBcql(blacklab, corpus, response.params.patt, 'word');
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const attribute = state.tokens[0].rootAttributeGroup.entries[0];
			if (!isCqlAttributeData(attribute)) throw new Error('Expected an attribute');
			expect(attribute.comparator).toBe('=');
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe(`[word="${regex}"]`);
		});

		test('keeps repeated tokens after joining a sentence boundary', async () => {
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(fixtures.sentence_repeat) } as unknown as BlackLabApi;
			const parsed = await parseBcql(blacklab, corpus, fixtures.sentence_repeat.params.patt, 'word');
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe('<s> [word="water"]{1,2} [word="fire"]');
		});

		test('preserves sensitivity, negation, and open repetitions when converting to the query builder', async () => {
			const blacklab = { getParsePattern: vi.fn().mockResolvedValue(fixtures.sensitive_negation) } as unknown as BlackLabApi;
			const parsed = await parseBcql(blacklab, corpus, fixtures.sensitive_negation.params.patt, 'word');
			const state = getQueryBuilderStateFromParsedQuery(parsed).query;
			const pattern = queryBuilderStateToPattern(state);
			expect(pattern && compileCql(pattern)).toBe('[word="(?-i)water.*"]{1,} [word!="fire"]');
		});

		test('interprets a simple word expression', async () => {
			const response = fixtures.simple;
			const blacklab = {
				getParsePattern: vi.fn().mockResolvedValue(response),
			} as unknown as BlackLabApi;

			await expect(parseBcql(blacklab, corpus + '-simple', response.params.patt, 'word')).resolves.toEqual([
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
