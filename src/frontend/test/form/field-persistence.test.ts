import { describe, expect, test } from 'vitest';

import { type CqlQueryBuilderData, type CqlQueryBuilderOptions } from '@/features/cql-query-builder/model';
import {
	annotationPosController,
	annotationSelectController,
	annotationTextController,
	createFormFieldNode,
	expertQueryController,
	filterCheckboxController,
	filterDateController,
	filterRadioController,
	filterRangeController,
	filterSelectController,
	parallelController,
	queryBuilderController,
	restoreFieldState,
	withinAttributeRangeController,
	withinController,
	type FieldController,
	type FieldControllerProps,
	type FormEmission,
} from '@/features/form';

import { createTestContext } from './helpers';

import { compileCql } from '@/shared/blacklab-query/compile';
import { type CqlPatternNode } from '@/shared/blacklab-query/nodes';

import QueryBuilderField from '@/features/form/fields/QueryBuilderField.vue';
import RawCqlField from '@/features/form/fields/RawCqlField.vue';

describe('field controller persistence', () => {
	const context = createTestContext();

	const options = [
		{ value: 'one', label: 'One' },
		{ value: 'two', label: 'Two' },
	];

	const selectConfig = {
		kind: 'field' as const,
		id: 'field',
		displayName: 'Field',
		metadataFieldId: 'field',
		options,
	};

	const annotationConfig = {
		kind: 'field' as const,
		id: 'field',
		displayName: 'Field',
		annotationId: 'field',
		options,
	};

	const parallelConfig = {
		kind: 'field' as const,
		id: 'parallel',
		childFieldTemplate: createFormFieldNode('parallel.query', expertQueryController, RawCqlField, {}),
		fieldOptions: [{ id: 'contents__en' }, { id: 'contents__nl' }, { id: 'contents__de' }],
		alignByOptions: ['word-alignment'],
	};

	const queryBuilderOptions: CqlQueryBuilderOptions = {
		indexId: 'test-corpus',
		defaultAnnotationId: 'word',
		textDirection: 'ltr',
		allAnnotationsMap: {},
		annotationOptions: [
			{ value: 'word', label: 'Word' },
			{ value: 'lemma', label: 'Lemma' },
		],
		autocomplete: async () => [],
	};

	const queryBuilderConfig = {
		kind: 'field' as const,
		id: 'querybuilder',
		options: queryBuilderOptions,
		displayName: 'Query',
	};

	const queryBuilderState: CqlQueryBuilderData = {
		tokens: [
			{
				id: 'token_original',
				properties: {
					optional: true,
					minRepeats: 1,
					maxRepeats: 3,
					beginOfSentence: true,
					endOfSentence: false,
				},
				rootAttributeGroup: {
					id: 'group_original',
					operator: '&',
					entries: [
						{
							id: 'attr_original',
							annotationId: 'word',
							comparator: '=',
							values: ['water;ship', 'literal,comma', 'literal=equals', 'literal\\slash', 'literal{brace}'],
							caseSensitive: false,
							uploadedValue: 'ui-only-root-upload',
						},
						{
							id: 'group_nested',
							operator: '|',
							entries: [
								{
									id: 'alternative',
									annotationId: 'word',
									comparator: '!=',
									values: ['boat'],
									caseSensitive: false,
								},
								{ id: 'attr_nested', annotationId: 'lemma', comparator: 'startsWith', values: ['boot'], caseSensitive: true, uploadedValue: 'ui-only-nested-upload' },
							],
						},
					],
				},
			},
		],
	};

	function repeatState(minRepeats: number, maxRepeats: number | null, optional = false): CqlQueryBuilderData {
		return {
			tokens: [
				{
					id: 'repeat_token',
					properties: { optional, minRepeats, maxRepeats, beginOfSentence: false, endOfSentence: false },
					rootAttributeGroup: {
						id: 'repeat_group',
						operator: '&',
						entries: [{ id: 'repeat_attribute', annotationId: 'word', comparator: '=', values: ['water'], caseSensitive: false }],
					},
				},
			],
		};
	}

	function compileQueryBuilderState(state: CqlQueryBuilderData): string | null {
		const emissions: FormEmission[] = [];
		queryBuilderController.collect(queryBuilderConfig, context, state, (name, value) => emissions.push({ name, value } as FormEmission));
		const pattern = emissions.find(emission => emission.name === 'patt')?.value as CqlPatternNode | undefined;
		return pattern ? compileCql(pattern) : null;
	}

	function stripQueryBuilderIds(value: CqlQueryBuilderData): CqlQueryBuilderData {
		return {
			tokens: value.tokens.map(token => ({
				id: '',
				properties: token.properties,
				rootAttributeGroup: stripGroupIds(token.rootAttributeGroup),
			})),
		};
	}

	function stripGroupIds(group: CqlQueryBuilderData['tokens'][number]['rootAttributeGroup']): CqlQueryBuilderData['tokens'][number]['rootAttributeGroup'] {
		return {
			id: '',
			operator: group.operator,
			entries: group.entries.map(entry => {
				if ('annotationId' in entry) {
					const { uploadedValue: _uploadedValue, ...attribute } = entry;
					return { ...attribute, id: '' };
				}
				return stripGroupIds(entry);
			}),
		};
	}

	function containsQueryBuilderUiState(group: CqlQueryBuilderData['tokens'][number]['rootAttributeGroup']): boolean {
		return group.entries.some(entry => ('annotationId' in entry ? Object.hasOwn(entry, 'uploadedValue') : containsQueryBuilderUiState(entry)));
	}

	const encode = <Kind extends string, State, Extra>(controller: FieldController<Kind, State, Extra>, state: State, config: FieldControllerProps<Extra>) =>
		controller.persistence.codec.encode(state, { config, runtime: context });

	const restore = <Kind extends string, State, Extra>(controller: FieldController<Kind, State, Extra>, payload: string, config: FieldControllerProps<Extra>): State =>
		restoreFieldState({ ...config, controller }, payload, context) as State;

	test('filter-select persistence restores one selected option', () => {
		expect(restore(filterSelectController, 'one', selectConfig)).toEqual(['one']);
	});

	test('filter-checkbox persistence restores comma-separated options', () => {
		expect(restore(filterCheckboxController, 'one,two', selectConfig)).toEqual(['one', 'two']);
	});

	test('annotation text keeps literal equals signs separate from case sensitivity and omits blank searches', () => {
		const state = { value: 'c=1', caseSensitive: true };
		expect(encode(annotationTextController, state, annotationConfig)).toBe('c=1;c=1');
		expect(restore(annotationTextController, 'c=1;c=1', annotationConfig)).toEqual(state);
		expect(encode(annotationTextController, { value: '', caseSensitive: true }, annotationConfig)).toBeNull();
	});

	test('annotation-select persistence restores comma-separated options', () => {
		expect(restore(annotationSelectController, 'one,two', annotationConfig)).toEqual(['one', 'two']);
	});

	test('filter-radio persistence restores one scalar option', () => {
		expect(restore(filterRadioController, 'one', selectConfig)).toBe('one');
	});

	test('filter-select persistence keeps unavailable options for correction', () => {
		const values = restore(filterSelectController, 'one,removed', selectConfig);
		expect(values).toEqual(['one', 'removed']);
		expect(encode(filterSelectController, values, selectConfig)).toBe('one,removed');
		expect(() => filterSelectController.collect(selectConfig, context, values, () => {})).toThrow('queryForm.unavailable');
	});

	test('range persistence decodes compact bounds', () => {
		const rangeConfig = { kind: 'field' as const, id: 'range', displayName: 'Range', metadataFieldId: 'range' };
		expect(restore(filterRangeController, '10:20', rangeConfig)).toEqual({ low: '10', high: '20', mode: 'strict' });
	});

	test('shared range persistence resolves configured modes per field', () => {
		const metadataConfig = { kind: 'field' as const, id: 'metadata-range', displayName: 'Range', fromField: 'from', toField: 'to', mode: 'permissive' as const };
		const withinConfig = { kind: 'field' as const, id: 'within-range', displayName: 'Range', elementName: 's', attributeName: 'length', mode: 'permissive' as const };
		const state = { low: '10', high: '', mode: 'permissive' as const };

		expect(encode(filterRangeController, state, metadataConfig)).toBe('10:;m=p');
		expect(restore(filterRangeController, '10:;m=p', { ...metadataConfig, mode: undefined })).toEqual(state);
		expect(encode(withinAttributeRangeController, state, withinConfig)).toBe('10:');
		expect(restore(withinAttributeRangeController, '10:', withinConfig)).toEqual(state);
		expect(restore(filterRangeController, '10:;m=p', { ...metadataConfig, mode: 'strict' })).toEqual({ ...state, mode: 'strict' });
	});

	test('range persistence rejects a missing range separator', () => {
		const rangeConfig = { kind: 'field' as const, id: 'range', displayName: 'Range', metadataFieldId: 'range' };
		expect(() => restore(filterRangeController, '10;m=s', rangeConfig)).toThrow('Expected two range bounds.');
	});

	test('dates preserve missing components and omit unused bounds and modes', () => {
		const config = { kind: 'field' as const, id: 'date', displayName: 'Date', metadataFieldId: 'year', range: false };
		const state = { startDate: { y: '2020', m: '', d: '10' }, endDate: { y: '2021', m: '01', d: '01' }, mode: 'permissive' as const };
		expect(encode(filterDateController, state, config)).toBe('2020--10');
		expect(restore(filterDateController, '2020--10', config)).toEqual({ startDate: state.startDate, endDate: { y: '', m: '', d: '' }, mode: 'strict' });
		expect(encode(filterDateController, { ...state, startDate: { y: '', m: '', d: '' } }, config)).toBeNull();
	});

	const dateConfig = { kind: 'field' as const, id: 'date', displayName: 'Date', metadataFieldId: 'date', range: true };

	test('date ranges preserve invalid and incomplete bounds for correction', () => {
		const state = { startDate: { y: '-1', m: '15', d: '' }, endDate: { y: '', m: '2', d: '1' }, mode: 'strict' as const };
		const encoded = encode(filterDateController, state, dateConfig)!;
		expect(restore(filterDateController, encoded, dateConfig)).toEqual(state);
	});

	test('date persistence decodes compact structured state', () => {
		expect(restore(filterDateController, '2020-01-02:2021-03-04;m=p', dateConfig)).toEqual({
			startDate: { y: '2020', m: '01', d: '02' },
			endDate: { y: '2021', m: '03', d: '04' },
			mode: 'permissive',
		});
	});

	test.each([
		['2020:;m=unknown', "Cannot decode unmapped value 'unknown'."],
		['2020-01-02-extra:', "Cannot restore date value '2020-01-02-extra' with more than three components."],
		['2020:;m=s;unexpected=value', "Unsupported object key 'unexpected'."],
	])('date persistence rejects malformed payload %s', (payload, error) => {
		expect(() => restore(filterDateController, payload, dateConfig)).toThrow(error);
	});

	test('part-of-speech persistence round-trips subannotation selections', () => {
		const posState = { pos: ['VERB'], number: ['singular', 'plural'] };
		expect(encode(annotationPosController, posState, {} as never)).toBe('pos:VERB;number:singular,plural');
		expect(restore(annotationPosController, 'pos:VERB;number:singular,plural', {} as never)).toEqual(posState);
	});

	test('within persistence decodes a configured element and attribute', () => {
		const withinConfig = {
			kind: 'field' as const,
			id: 'within',
			options: [{ value: 's', label: 'Sentence', attributes: [{ value: 'type', label: 'Type' }] }],
		};
		expect(restore(withinController, 's;type=quote', withinConfig)).toEqual({ element: 's', attributes: { type: 'quote' } });
	});

	test.each(['removed', 's;removed=value'])('preserves %s with unavailable within options', payload => {
		const config = { kind: 'field' as const, id: 'within', options: [{ value: 's', attributes: [{ value: 'type' }] }] };
		const state = restore(withinController, payload, config);
		expect(encode(withinController, state, config)).toBe(payload);
		expect(() => withinController.collect(config, context, state, () => {})).toThrow('queryForm.unavailable');
	});

	test('keeps only populated builder tokens and attributes, preserving escaped values and order', () => {
		const state = repeatState(1, 1, false);
		const token = state.tokens[0];
		const blank = queryBuilderController.createDefaultState(queryBuilderConfig, context).tokens[0];
		const attr = token.rootAttributeGroup.entries[0];
		if (!('annotationId' in attr)) throw new Error('Expected attribute');
		token.rootAttributeGroup.entries = [{ id: 'nested', operator: '|', entries: [attr, ...blank.rootAttributeGroup.entries] }];
		state.tokens.unshift(blank);
		state.tokens.push({ ...token, rootAttributeGroup: { ...token.rootAttributeGroup, entries: [{ ...attr, annotationId: 'lemma', values: ['boat'] }] } });
		expect(encode(queryBuilderController, state, queryBuilderConfig)).toBe('word=water,lemma=boat');
		for (const values of [['a,b', 'x;y'], ['a&b'], ['{a},b;c=d&f'], ['a\\b', 'x,y']]) {
			attr.values = values;
			attr.caseSensitive = true;
			const encoded = encode(queryBuilderController, state, queryBuilderConfig)!;
			const restored = restore(queryBuilderController, encoded, queryBuilderConfig);
			expect(compileQueryBuilderState(restored)).toEqual(compileQueryBuilderState(state));
			expect(encode(queryBuilderController, restored, queryBuilderConfig)).toBe(encoded);
		}
	});

	test('query-builder persistence restores semantic state with fresh ids and no uploaded UI values', () => {
		const encoded = encode(queryBuilderController, queryBuilderState, queryBuilderConfig);
		const restored = restore(queryBuilderController, encoded!, queryBuilderConfig) as CqlQueryBuilderData;
		expect(stripQueryBuilderIds(restored)).toEqual(stripQueryBuilderIds(queryBuilderState));
		expect(restored.tokens[0].id).not.toBe(queryBuilderState.tokens[0].id);
		expect(restored.tokens[0].rootAttributeGroup.id).not.toBe(queryBuilderState.tokens[0].rootAttributeGroup.id);
		expect(encoded).not.toContain('ui-only-root-upload');
		expect(encoded).not.toContain('ui-only-nested-upload');
		expect(containsQueryBuilderUiState(restored.tokens[0].rootAttributeGroup)).toBe(false);
	});

	test.each([
		{ name: 'default', min: 1, max: 1, optional: false, cql: '[word="water"]' },
		{ name: 'exact', min: 2, max: 2, optional: false, cql: '[word="water"]{2}' },
		{ name: 'finite range', min: 2, max: 4, optional: false, cql: '[word="water"]{2,4}' },
		{ name: 'zero minimum', min: 0, max: 4, optional: false, cql: '[word="water"]{0,4}' },
		{ name: 'unbounded maximum', min: 2, max: null, optional: false, cql: '[word="water"]{2,}' },
		{ name: 'zero or more', min: 0, max: null, optional: false, cql: '[word="water"]{0,}' },
		{ name: 'optional token', min: 1, max: 1, optional: true, cql: '[word="water"]?' },
		{ name: 'optional finite', min: 2, max: 4, optional: true, cql: '[word="water"]{2,4}?' },
		{ name: 'optional with a zero minimum', min: 0, max: 4, optional: true, cql: '[word="water"]{0,4}?' },
	])('round-trips $name repeat bounds and CQL', ({ min, max, optional, cql }) => {
		const state = repeatState(min, max, optional);
		const encoded = encode(queryBuilderController, state, queryBuilderConfig)!;
		const restored = restore(queryBuilderController, encoded, queryBuilderConfig) as CqlQueryBuilderData;
		const restoredProperties = restored.tokens[0].properties;

		expect(compileQueryBuilderState(restored)).toBe(cql);
		expect(restoredProperties).toMatchObject({ minRepeats: min, maxRepeats: max, optional });
		expect(encoded.includes('x=')).toBe(max !== 1);
		expect(encoded.includes('x=*')).toBe(max === null);
	});

	test.each([
		[-1, 2],
		[0, -1],
		[0, 1.5],
		[4, 2],
	])('preserves invalid repeat bounds %i to %s for correction', (min, max) => {
		const state = repeatState(min, max);
		const encoded = encode(queryBuilderController, state, queryBuilderConfig)!;
		const restored = restore(queryBuilderController, encoded, queryBuilderConfig);
		expect(restored.tokens[0].properties).toMatchObject({ minRepeats: min, maxRepeats: max });
		expect(() => compileQueryBuilderState(restored)).toThrow('queryForm.invalidRepeat');
	});

	test('query-builder persistence omits its default state', () => {
		expect(encode(queryBuilderController, queryBuilderController.createDefaultState(queryBuilderConfig, context), queryBuilderConfig)).toBeNull();
	});

	test('round-trips querybuilder state through parallel child payloads', () => {
		const config = {
			...parallelConfig,
			childFieldTemplate: createFormFieldNode('parallel.querybuilder', queryBuilderController, QueryBuilderField, {
				displayName: queryBuilderConfig.displayName,
				options: queryBuilderConfig.options,
			}),
		};
		const defaultTargetState = queryBuilderController.createDefaultState(queryBuilderConfig, context);
		const encoded = encode(
			parallelController,
			{
				source: 'contents__en',
				targets: ['contents__nl'],
				alignBy: 'word-alignment',
				childStates: { contents__en: queryBuilderState, contents__nl: defaultTargetState },
			},
			config,
		);
		expect(encoded).toBe(
			encode(
				parallelController,
				{
					source: 'contents__en',
					targets: ['contents__nl'],
					alignBy: 'word-alignment',
					childStates: { contents__en: queryBuilderState },
				},
				config,
			),
		);
		const restored = restore(parallelController, encoded!, config) as { childStates: Record<string, CqlQueryBuilderData> };
		expect(stripQueryBuilderIds(restored.childStates.contents__en)).toEqual(stripQueryBuilderIds(queryBuilderState));
		expect(stripQueryBuilderIds(restored.childStates.contents__nl)).toEqual(stripQueryBuilderIds(defaultTargetState));
	});
});
