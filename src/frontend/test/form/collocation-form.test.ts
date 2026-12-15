// @vitest-environment jsdom

import { createMockApi } from '@test/mocks/api';
import { createMockTranslate } from '@test/mocks/i18n';
import { DOMWrapper, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { parseQuery, stringifyQuery } from 'vue-router';

import * as UIStore from '@/app/legacy-stores/ui-store';
import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import { FormSystem, createCollocationTarget, type CollocationPatternOptions, type CollocationPatternState, type CollocateState } from '@/features/form';
import { submittedSearchFromResult } from '@/pages/search/model/submitted-search';
import { writeSearchQuery, readSearchQuery } from '@/pages/search/url/search-query';

import { annotation, createCorpus, createSearchFormFixture, readSearchFormState, selectRenderedForm, type SearchFormFixture } from './search-form-fixture';

import { optionLabel } from '@/shared/options';

let fixture: SearchFormFixture;

beforeEach(() => {
	fixture = createSearchFormFixture();
});

afterEach(() => {
	fixture.scope.stop();
	vi.restoreAllMocks();
});

describe('Collocation form', () => {
	test.each([
		{ version: '4.4.0', available: false },
		{ version: '5.0.0', available: true },
		{ version: '6.0.0', available: true },
		{ version: 'dev', available: true },
	])('gates Collocations for BlackLab $version runtime with a BlackLab 4 index', ({ version, available }) => {
		const corpus = createCorpus();
		corpus.runtimeVersion = version;
		const definition = fixture.createRuntime(corpus).definition;

		expect(definition.getContainer(ids.collocationsSection()) !== null).toBe(available);
		expect(definition.getForm(ids.collocationsForm()) !== null).toBe(available);
	});

	test('adds Collocations after Search and Explore with its public heading', () => {
		const runtime = fixture.createRuntime();
		const definition = runtime.definition;

		expect(definition.getRoot().children.map(node => node.id)).toEqual([ids.searchSection(), ids.exploreSection(), ids.collocationsSection()]);
		expect(definition.getView(ids.collocationsSectionHeading())).not.toBeNull();
	});

	test('edits and compiles Collocations through the rendered controls while retaining a disabled collocate draft', async () => {
		const runtime = fixture.createRuntime();
		runtime.state.uiState.value[ids.root()] = ids.collocationsSection();
		const wrapper = mount(FormSystem, { attachTo: document.body, props: { runtime } });
		await nextTick();
		const [keyword, collocate, context] = wrapper.findAll('.blf-collocation-section');

		expect(wrapper.findAll('.blf-collocation-section')).toHaveLength(3);
		expect(wrapper.findAll('.blf-collocation-pattern-modes button')).toHaveLength(3);
		await keyword.get('.blf-collocation-simple-control input[type="text"]').setValue('ship');
		const toggle = collocate.get('input[type="checkbox"]');
		expect(toggle.attributes('aria-expanded')).toBe('false');
		await toggle.setValue(true);
		await collocate.get('.blf-collocation-simple-control input[type="text"]').setValue('boat');
		await toggle.setValue(false);
		expect(collocate.find('.blf-collocation-pattern-editor').exists()).toBe(false);
		expect(runtime.compile(ids.collocationsForm()).params).not.toHaveProperty('collpatt');
		await toggle.setValue(true);
		expect(toggle.attributes('aria-expanded')).toBe('true');
		expect((collocate.get('input[type="text"]').element as HTMLInputElement).value).toBe('boat');

		const [before, after] = context.findAll('input[type="number"]');
		expect(before.attributes('min')).toBe('0');
		await before.setValue('3');
		await after.setValue('4');
		const annotationPicker = context.get('.combobox');
		await annotationPicker.get('button').trigger('click');
		await new DOMWrapper(document.body).get(`.combobox-menu[data-menu-id="${annotationPicker.attributes('data-menu-id')}"] [data-value="lemma"]`).trigger('click');
		await context.get('input[type=checkbox]').setValue(true);

		const compiled = runtime.compile(ids.collocationsForm());
		expect(compiled.params).toMatchObject({
			patt: '[word="ship"]',
			collpatt: '[word="boat"]',
			context: '3:4',
			group: 'hit:lemma',
		});
		const query = parseQuery(stringifyQuery(writeSearchQuery({ submitted: submittedSearchFromResult(compiled), global: readSearchQuery({}, 20).global })));
		expect(Object.keys(query).filter(key => key.startsWith('f.coll:'))).toEqual(['f.coll:keyword', 'f.coll:collocate']);
		const restored = readSearchFormState(runtime, query);
		expect(restored.rawOverrides).toEqual({});
		expect(restored.issues).toEqual([]);
		runtime.state.replaceState(restored);
		expect(runtime.compile(ids.collocationsForm()).params).toEqual(compiled.params);
	});

	test('explains a blocked submission until the keyword or restored context is corrected', async () => {
		const runtime = fixture.createRuntime();
		runtime.state.uiState.value[ids.root()] = ids.collocationsSection();
		const wrapper = mount(FormSystem, { props: { runtime } });
		const form = wrapper.get('form');
		const alert = '[role="alert"]';
		expect(form.find(alert).exists()).toBe(false);

		await form.trigger('submit');
		expect(form.get(alert).text()).toBe('collocations.keywordRequired');
		await form.get('.blf-collocation-simple-control input[type="text"]').setValue('ship');
		expect(form.find(alert).exists()).toBe(false);

		runtime.state.rawOverrides.value = { context: '1:2:3' };
		await form.trigger('submit');
		expect(form.get(alert).text()).toBe('collocations.invalidContext');
		await wrapper.get('.blf-raw-override button').trigger('click');
		expect(form.find(alert).exists()).toBe(false);
	});

	test('disables only the field owning a restored override, including embedded simple editors', async () => {
		const runtime = fixture.createRuntime();
		runtime.state.uiState.value[ids.root()] = ids.collocationsSection();
		runtime.state.rawOverrides.value = { patt: '[word="ship"]' };
		const wrapper = mount(FormSystem, { props: { runtime } });
		const [keyword, collocate, context] = wrapper.findAll('.blf-collocation-section');
		await collocate.get('input[type=checkbox]').setValue(true);
		expect(keyword.get('input[type=text]').attributes('disabled')).toBeDefined();
		expect(collocate.get('input[type=text]').attributes('disabled')).toBeUndefined();
		expect(context.get('input[type=number]').attributes('disabled')).toBeUndefined();
		runtime.state.rawOverrides.value = { collpatt: '[lemma="boat"]' };
		await nextTick();
		expect(keyword.get('input[type=text]').attributes('disabled')).toBeUndefined();
		expect(collocate.get('input[type=text]').attributes('disabled')).toBeDefined();
		expect(collocate.get('input[type=checkbox]').attributes('disabled')).toBeDefined();
	});

	test('a raw collocation group locks both grouping controls but leaves Explore grouping editable', async () => {
		const runtime = fixture.createRuntime();
		const group = 'hit:lemma:i,hit:pos:s';
		runtime.state.replaceState(readSearchFormState(runtime, { colltype: 'proximity', patt: '[word="ship"]', context: '5', group }));
		const wrapper = mount(FormSystem, { props: { runtime } });
		const context = wrapper.findAll('.blf-collocation-section')[2];
		expect(context.get('.combobox button').attributes('disabled')).toBeDefined();
		expect(context.get('input[type=checkbox]').attributes('disabled')).toBeDefined();

		selectRenderedForm(runtime, ids.exploreForm('frequency'));
		await nextTick();
		expect(wrapper.get('.combobox button').attributes('disabled')).toBeUndefined();
		expect(runtime.compile(ids.exploreForm('frequency')).params.group).toBe('hit:word');
	});

	test('compiles the collocation form with its shared filter region', () => {
		const runtime = fixture.createRuntime();
		const state = runtime.state.state.value;
		const keyword = state[ids.collocationsField('keyword')] as CollocationPatternState;
		const collocate = state[ids.collocationsField('collocate')] as CollocateState;
		keyword.mode = 'expert';
		keyword.expert = ' [word="ship"] ';
		collocate.enabled = true;
		collocate.pattern.mode = 'expert';
		collocate.pattern.expert = ' [pos="N.*"] ';
		state[ids.collocationsField('context')] = { before: 3, after: 4 };
		state[ids.collocationsField('group')] = { annotation: 'lemma', sensitive: false };
		state[ids.metadataFilter('author')] = { value: 'Austen', caseSensitive: false };

		expect(runtime.compile(ids.collocationsForm())).toMatchObject({
			formId: ids.collocationsForm(),
			params: {
				group: 'hit:lemma:i',
				collpatt: '[pos="N.*"]',
				colltype: 'proximity',
				context: '3:4',
				filter: 'author:(Austen)',
				patt: '[word="ship"]',
			},
			resultPreset: 'table',
			targetView: 'hits',
		});
	});

	test('uses deferred labels for usable forward-index annotations from the main field only', () => {
		const corpus = createCorpus();
		const mainField = corpus.allAnnotatedFieldsMap.contents;
		mainField.annotations.internal = annotation('internal', { isInternal: true });
		mainField.annotations.no_forward_index = annotation('no_forward_index', { hasForwardIndex: false });
		const locale = ref('en');
		const translate = createMockTranslate();
		const runtime = fixture.createSystem({
			blacklabApi: createMockApi().blacklabApi,
			corpus,
			translate: {
				...translate,
				$tAnnotDisplayName: value => `${locale.value}:${value.id}`,
			},
		}).runtime.value!;
		const field = runtime.definition.getField(ids.collocationsField('keyword')) as unknown as CollocationPatternOptions;

		expect(field.options.defaultAnnotationId).toBe('word');
		expect(field.annotationOptions.map(option => option.value)).toEqual(['word', 'lemma', 'word_or_lemma', 'pos']);
		expect(field.annotationOptions[0].field).toMatchObject({ showLabel: false, controls: 'simple' });
		expect(optionLabel(field.annotationOptions[0])).toBe('en:word');
		locale.value = 'nl';
		expect(optionLabel(field.annotationOptions[0])).toBe('nl:word');
	});

	test('omits Collocations instead of falling back when the main annotation has no forward index', () => {
		const corpus = createCorpus();
		corpus.allAnnotatedFieldsMap.contents.annotations.word.hasForwardIndex = false;
		const definition = fixture.createRuntime(corpus).definition;

		expect(definition.getRoot().children.map(node => node.id)).toEqual([ids.searchSection(), ids.exploreSection()]);
		expect(definition.getContainer(ids.collocationsSection())).toBeNull();
		expect(definition.getForm(ids.collocationsForm())).toBeNull();
		expect(definition.getField(ids.collocationsField('keyword'))).toBeNull();
	});

	test('rejects a customized collocation target on unsupported BlackLab versions', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const customFormId = 'custom/collocations-form';
		const unregister = fixture.registry.registerForm({
			customize(form) {
				const customForm = (form.newForm as (id: string, config: { target: ReturnType<typeof createCollocationTarget> }) => ReturnType<typeof form.newForm>)(customFormId, {
					target: createCollocationTarget('word'),
				});
				form.graph.getContainer(form.ids.searchFormsContainer())!.addChildren(customForm);
			},
		});

		try {
			const corpus = createCorpus();
			corpus.runtimeVersion = '4.4.0';
			const definition = fixture.createRuntime(corpus).definition;

			expect(definition.getForm(customFormId)).toBeNull();
			expect(error).toHaveBeenCalledWith(
				'Error in search form graph customization callback:',
				expect.objectContaining({ message: "Collocation form target 'custom/collocations-form' requires BlackLab 5 or newer, or dev; this server reports '4.4.0'." }),
			);
			expect(fixture.createRuntime().definition.getForm(customFormId)).not.toBeNull();
		} finally {
			unregister();
		}
	});

	test('keeps collocation-owned within semantics when the shared search control is hidden', () => {
		const corpus = createCorpus();
		corpus.relations = {
			relations: {},
			spans: {
				l: { count: 1 },
				p: { count: 1 },
			},
		};
		const state = UIStore.getState();
		state.search.shared.within.enabled = true;
		state.search.shared.within.elements = [
			{ value: '', label: 'Document', title: null },
			{ value: 'l', label: 'Line', title: null },
			{ value: 'p', label: 'Paragraph', title: null },
		];
		state.search.shared.within.sentenceElement = 'p';
		const system = fixture.createSystem({
			blacklabApi: createMockApi().blacklabApi,
			corpus,
			translate: createMockTranslate(),
		});
		const initialRuntime = system.runtime.value!;
		expect(initialRuntime.definition.getField(ids.withinField())).not.toBeNull();

		const unregister = fixture.registry.registerForm(form => form.configureWithin({ enabled: false }));

		try {
			const replacementRuntime = system.runtime.value!;
			const within = replacementRuntime.definition.getField(ids.collocationsField('within')) as unknown as { options: Array<{ value: string }> };
			expect(replacementRuntime.definition.getField(ids.withinField())).toBeNull();
			expect(replacementRuntime.state.state.value[ids.collocationsField('within')]).toMatchObject({ element: 'p' });
			expect(within.options.map(option => option.value)).toEqual(['', 'l', 'p']);

			const restored = readSearchFormState(replacementRuntime, {
				'f.form': ids.collocationsForm(),
				'f.coll:keyword': 'word=god',
				'f.coll:within': 'p',
				within: 'p',
			});
			expect(restored.rawOverrides).not.toHaveProperty('within');
			expect(restored.state[ids.collocationsField('within')]).toMatchObject({ element: 'p' });
			replacementRuntime.state.replaceState(restored);
			const compiled = replacementRuntime.compile(ids.collocationsForm());
			expect(compiled.params).toMatchObject({ within: 'p' });
			expect(compiled.encoded['f.coll:within']).toBeUndefined();
			replacementRuntime.state.state.value[ids.collocationsField('within')] = { element: null, attributes: {} };
			const documentScope = replacementRuntime.compile(ids.collocationsForm());
			expect(documentScope.params).not.toHaveProperty('within');
			expect(readSearchFormState(replacementRuntime, { ...documentScope.encoded, patt: documentScope.params.patt, colltype: 'proximity' }).state[ids.collocationsField('within')]).toMatchObject({
				element: null,
			});
		} finally {
			unregister();
		}
	});

	test('allows a customization to remove grouping without changing other controls or the table preset', () => {
		const unregister = fixture.registry.registerForm({
			customize(form) {
				form.graph.getContainer(form.ids.collocationsGroup('context'))!.removeChild(form.ids.collocationsField('group'));
			},
		});
		try {
			const runtime = fixture.createRuntime();
			const state = runtime.state.state.value;
			(state[ids.collocationsField('keyword')] as CollocationPatternState).simple.fieldState = { value: 'ship', caseSensitive: false };
			const result = runtime.compile(ids.collocationsForm());
			expect(result).toMatchObject({ resultPreset: 'table', params: { patt: '[word="ship"]', group: 'hit:word:i' }, issues: [] });
			expect(result.encoded).not.toHaveProperty(['f.coll:group']);
		} finally {
			unregister();
		}
	});

	test('rebuilds and restores a customized range filter in the collocation form', () => {
		const system = fixture.createSystem({
			blacklabApi: createMockApi().blacklabApi,
			corpus: createCorpus(),
			translate: createMockTranslate(),
		});
		expect(system.runtime.value!.definition.getField('witnessYear-range')).toBeNull();
		const unregister = fixture.registry.registerForm({
			customize(form) {
				form.graph
					.getContainer(form.ids.sharedFilters())!
					.prependChild(
						form.metadataMultiFieldRange(
							{ id: 'witnessYear-range', defaultDisplayName: 'Witness Year' },
							{ id: 'witnessYear-range', fromField: 'witness_year_from', toField: 'witness_year_to', inputType: 'number' },
						),
					);
			},
		});

		try {
			const replacementRuntime = system.runtime.value!;
			const restored = readSearchFormState(replacementRuntime, {
				'f.form': ids.collocationsForm(),
				'f.coll:keyword': 'word=god',
				'f.witness_year_from-witness_year_to': '1300:1310',
				filter: '(witness_year_from:[1300 TO 1310] AND witness_year_to:[1300 TO 1310])',
			});
			expect(restored.state['witnessYear-range']).toEqual({ low: '1300', high: '1310', mode: 'strict' });
			expect(restored.rawOverrides).not.toHaveProperty('filter');
			replacementRuntime.state.replaceState(restored);
			expect(replacementRuntime.compile(ids.collocationsForm()).params.filter).toBe('(witness_year_from:[1300 TO 1310] AND witness_year_to:[1300 TO 1310])');
		} finally {
			unregister();
		}
	});
});
