// @vitest-environment jsdom

import { DOMWrapper, mount } from '@vue/test-utils';
import { describe, expect, test } from 'vitest';
import { defineComponent, h, nextTick, type PropType } from 'vue';

import { createFormFieldNode, defineFieldController, FormRuntime, FormSystem, restoreFieldState, type NamedFieldDefinition } from '@/features/form';
import { createDefaultTextFieldState, type TextFieldDefinition, type TextFieldState } from '@/features/form/fields/generic/text-field';
import type { TokenSequenceCreateField, TokenSequenceFieldConfig, TokenSequenceFieldState } from '@/features/form/fields/token-sequence-field';
import { tokenSequenceController } from '@/features/form/model/controllers/token-sequence-controller';

import { createTestBuilder } from './helpers';

import { annotation, filter } from '@/shared/blacklab-query/nodes';
import { object, scalar } from '@/shared/persistence-codec';

import NumberField from '@/features/form/fields/generic/NumberField.vue';
import SelectField from '@/features/form/fields/generic/SelectField.vue';
import TextField from '@/features/form/fields/generic/TextField.vue';
import TokenSequenceField from '@/features/form/fields/TokenSequenceField.vue';
import ContainerRenderer from '@/features/form/ui/ContainerRenderer.vue';

type ChildControllerConfig = {
	annotationId: string;
	persistKey: string;
};

const childController = defineFieldController<'token-sequence-test-child', TextFieldDefinition, ChildControllerConfig>({
	kind: 'token-sequence-test-child',
	createDefaultState: createDefaultTextFieldState,
	persistence: {
		key: config => config.persistKey,
		codec: object({
			value: scalar()
				.first()
				.refine(value => {
					if (value === 'invalid') throw new Error('nested child error');
				}),
			caseSensitive: scalar()
				.transform<boolean>({ encode: value => (value ? '1' : '0'), decode: value => value === '1' })
				.default(false)
				.at('c'),
		}).default(createDefaultTextFieldState()),
	},
	outputs: ['patt'],
	collect(config, _runtime, state, emit) {
		if (!state.value) return;
		const pattern = annotation(config.annotationId, 'wildcard', state.value, state.caseSensitive ? { caseSensitive: true } : undefined);
		if (pattern) emit('patt', pattern);
	},
});

type LemmaFieldState = { exact: boolean; lemma: string };
type LemmaFieldDefinition = NamedFieldDefinition<LemmaFieldState, ChildControllerConfig>;

const LemmaField = defineComponent({
	props: {
		disabled: Boolean,
		displayName: { type: String, required: true },
		htmlId: { type: String, required: true },
		modelValue: { type: Object as PropType<LemmaFieldState>, required: true },
	},
	emits: { 'update:modelValue': (_value: LemmaFieldState) => true },
	setup(props, { emit }) {
		return () =>
			h('input', {
				id: `${props.htmlId}_lemma`,
				disabled: props.disabled,
				value: props.modelValue.lemma,
				onInput: (event: Event) => emit('update:modelValue', { ...props.modelValue, lemma: (event.target as HTMLInputElement).value }),
			});
	},
});

const lemmaChildController = defineFieldController<'token-sequence-test-lemma', LemmaFieldDefinition>({
	kind: 'token-sequence-test-lemma',
	createDefaultState: () => ({ exact: true, lemma: '' }),
	persistence: {
		key: config => config.persistKey,
		codec: object({
			lemma: scalar().first(),
			exact: scalar()
				.transform<boolean>({ encode: value => (value ? '1' : '0'), decode: value => value === '1' })
				.default(true)
				.at('e'),
		}).default({ exact: true, lemma: '' }),
	},
	outputs: ['patt'],
	collect(config, _runtime, state, emit) {
		if (!state.lemma) return;
		const pattern = annotation(config.annotationId, state.exact ? 'literal' : 'wildcard', state.lemma);
		if (pattern) emit('patt', pattern);
	},
});

function createFixture(presentation: Pick<TokenSequenceFieldConfig, 'size' | 'layout' | 'controls'> = { size: 'large' }, minLength = 1) {
	const builder = createTestBuilder();
	const sequence = builder.newField('explore.ngram.tokens', tokenSequenceController, TokenSequenceField, {
		createField: (({ annotationId, id, size, controls }) => {
			const config = {
				annotationId,
				displayName: annotationId === 'word' ? 'Word' : 'Lemma',
				persistKey: `${annotationId}-value`,
				showLabel: false,
				size,
			};
			return annotationId === 'word' ? createFormFieldNode(id, childController, TextField, { ...config, controls }) : createFormFieldNode(id, lemmaChildController, LemmaField, config);
		}) satisfies TokenSequenceCreateField,
		selectorOptions: [
			{ value: 'word', label: 'Word' },
			{ value: 'lemma', label: 'Lemma' },
		],
		defaultFieldId: 'word',
		minLength,
		maxLength: 5,
		defaultLength: 2,
		lengthDisplayName: 'N-gram length',
		selectorDisplayName: 'Property',
		selectorPlaceholder: 'Choose a property',
		persistKey: 'ngram-tokens',
		...presentation,
	});
	builder.newForm('explore.ngram', ContainerRenderer, {}).addChildren(sequence);
	return { builder, runtime: new FormRuntime(builder), sequence };
}

function sequenceState(runtime: FormRuntime): TokenSequenceFieldState {
	return runtime.state.state.value['explore.ngram.tokens'] as TokenSequenceFieldState;
}

const gatheredChildController = defineFieldController<'token-sequence-gathered-child', TextFieldDefinition, ChildControllerConfig>({
	...childController,
	kind: 'token-sequence-gathered-child',
	outputs: ['patt', 'filter'],
	collect(config, _runtime, state, emit) {
		if (state.value === 'throw') throw new Error('embedded child error');
		if (state.value === 'filter') {
			emit('filter', filter('author', 'literal', 'Austen')!);
			return;
		}
		const pattern = annotation(config.annotationId, 'wildcard', state.value);
		if (pattern) emit('patt', pattern);
	},
	summarize(_config, _runtime, state, emit) {
		if (state.value) emit({ label: 'Child', value: state.value });
	},
});

function createGatheredChildrenFixture() {
	const builder = createTestBuilder();
	const sequence = builder.newField('explore.ngram.tokens', tokenSequenceController, TokenSequenceField, {
		createField: (({ annotationId, id, size, controls }) =>
			createFormFieldNode(id, gatheredChildController, TextField, {
				annotationId,
				size,
				controls,
				displayName: 'Word',
				persistKey: 'word-value',
			})) satisfies TokenSequenceCreateField,
		selectorOptions: [{ value: 'word', label: 'Word' }],
		defaultFieldId: 'word',
		minLength: 1,
		maxLength: 3,
		defaultLength: 2,
		lengthDisplayName: 'N-gram length',
		selectorDisplayName: 'Property',
		persistKey: 'ngram-tokens',
	});
	builder.newForm('explore.ngram', ContainerRenderer, {}).addChildren(sequence);
	return { runtime: new FormRuntime(builder), sequence };
}

describe('token sequence composite field', () => {
	describe('defaults and compilation', () => {
		test('creates the configured number of independent active token defaults', () => {
			const { runtime } = createFixture();
			const state = sequenceState(runtime);
			expect(state).toEqual([
				{ fieldId: 'word', fieldState: { value: '', caseSensitive: false } },
				{ fieldId: 'word', fieldState: { value: '', caseSensitive: false } },
			]);
			(state[0].fieldState as TextFieldState).value = 'first only';
			expect(state[1].fieldState).toEqual({ value: '', caseSensitive: false });
		});

		test('compiles blank children as ordered any-token patterns', () => {
			const { runtime } = createFixture();
			const state = sequenceState(runtime);
			state[0].fieldState = { value: 'water', caseSensitive: false } satisfies TextFieldState;
			state[1] = { fieldId: 'lemma', fieldState: { exact: true, lemma: '' } satisfies LemmaFieldState };
			expect(runtime.compile('explore.ngram').params.patt).toBe('[word="water"] []');
		});

		test('compiles populated children through their selected controllers', () => {
			const { runtime } = createFixture();
			const state = sequenceState(runtime);
			state[0].fieldState = { value: 'water', caseSensitive: false } satisfies TextFieldState;
			state[1] = { fieldId: 'lemma', fieldState: { exact: false, lemma: 'run*' } satisfies LemmaFieldState };
			expect(runtime.compile('explore.ngram').params.patt).toBe('[word="water"] [lemma="run.*"]');
		});

		test('reports embedded controller errors from the compound controller', () => {
			const { runtime } = createGatheredChildrenFixture();
			const state = sequenceState(runtime);
			state[0].fieldState = { value: 'throw', caseSensitive: false };
			state[1].fieldState = { value: 'water', caseSensitive: false };

			const compiled = runtime.compile('explore.ngram');

			expect(compiled.params).not.toHaveProperty('patt');
			expect(compiled.issues).toContainEqual({ severity: 'error', message: "Controller for 'explore.ngram.tokens' failed: embedded child error" });
			expect(compiled.summaries.filter(summary => summary.label === 'Child').map(summary => summary.value)).toEqual(['throw', 'water']);
		});

		test('fails compound collection when a child emits an unexpected output', () => {
			const { runtime } = createGatheredChildrenFixture();
			const state = sequenceState(runtime);
			state[0].fieldState = { value: 'filter', caseSensitive: false };
			state[1].fieldState = { value: 'water', caseSensitive: false };

			const compiled = runtime.compile('explore.ngram');

			expect(compiled.params).not.toHaveProperty('patt');
			expect(compiled.params).not.toHaveProperty('filter');
			expect(compiled.issues).toContainEqual({
				severity: 'error',
				message: "Controller for 'explore.ngram.tokens' failed: Unexpected 'filter' output from embedded field 'explore.ngram.tokens.token.0.word'.",
			});
		});
	});

	describe('layout', () => {
		test('configures a bounded horizontal length control and simple token editors', () => {
			const { runtime } = createFixture({ size: 'large', layout: 'horizontal', controls: 'simple' });
			const wrapper = mount(FormSystem, {
				props: { runtime },
			});

			const length = wrapper.findComponent(NumberField);
			expect(length.props()).toMatchObject({ min: 1, max: 5, step: 1, layout: 'horizontal', size: 'large' });
			expect(wrapper.get('.blf-token-sequence-field').classes()).not.toContain('blf-field-horizontal');

			const selectors = wrapper.findAllComponents(SelectField);
			expect(selectors).toHaveLength(2);
			for (const selector of selectors) {
				expect(selector.props()).toMatchObject({ layout: undefined, size: 'large', showLabel: false });
			}
			const editors = wrapper.findAllComponents(TextField);
			expect(editors).toHaveLength(2);
			for (const editor of editors) {
				expect(editor.props()).toMatchObject({ layout: undefined, size: 'large', showLabel: false, controls: 'simple' });
			}
		});
	});

	describe('editing', () => {
		test('growing the sequence appends fresh default tokens', async () => {
			const { runtime } = createFixture();
			const wrapper = mount(FormSystem, {
				props: { runtime },
			});

			await wrapper.findComponent(NumberField).get('input[type="number"]').setValue('4');
			expect(sequenceState(runtime)).toHaveLength(4);
			expect(sequenceState(runtime)[3]).toEqual({ fieldId: 'word', fieldState: { value: '', caseSensitive: false } });
		});

		test('switches custom child state through the selector and preserves edits when reselected', async () => {
			const { runtime } = createFixture();
			const wrapper = mount(FormSystem, { props: { runtime } });
			await wrapper.findAllComponents(TextField)[0].get('input[type="text"]').setValue('draft');
			const selector = wrapper.findAllComponents(SelectField)[0];

			await selector.get('.menu-button').trigger('click');
			const menuId = selector.get('.combobox').attributes('data-menu-id');
			const option = () => new DOMWrapper(document.body).get(`.combobox-menu[data-menu-id="${menuId}"] .menu-option[data-value="lemma"]`);
			await option().trigger('click');
			expect(sequenceState(runtime)[0]).toEqual({ fieldId: 'lemma', fieldState: { exact: true, lemma: '' } });

			await wrapper.getComponent(LemmaField).get('input').setValue('walk');
			await selector.get('.menu-button').trigger('click');
			await option().trigger('click');
			expect(sequenceState(runtime)[0]).toEqual({ fieldId: 'lemma', fieldState: { exact: true, lemma: 'walk' } });
		});

		test('a patt override disables and clearing it re-enables nested token editors', async () => {
			const { runtime } = createFixture();
			const wrapper = mount(FormSystem, {
				props: { runtime },
			});
			runtime.state.rawOverrides.value.patt = '[word="fixed"]';
			await nextTick();
			expect(wrapper.findAllComponents(TextField)[0].get('input[type="text"]').attributes('disabled')).toBeDefined();
			delete runtime.state.rawOverrides.value.patt;
			await nextTick();
			expect(wrapper.findAllComponents(TextField)[0].get('input[type="text"]').attributes('disabled')).toBeUndefined();
		});

		test('shrinking then regrowing creates fresh trailing token state', async () => {
			const { runtime } = createFixture();
			const wrapper = mount(FormSystem, {
				props: { runtime },
			});
			sequenceState(runtime)[1].fieldState = { value: 'discarded', caseSensitive: false } satisfies TextFieldState;
			await wrapper.findComponent(NumberField).get('input[type="number"]').setValue('1');
			expect(sequenceState(runtime)).toHaveLength(1);
			await wrapper.findComponent(NumberField).get('input[type="number"]').setValue('2');
			expect(sequenceState(runtime)[1]).toEqual({ fieldId: 'word', fieldState: { value: '', caseSensitive: false } });
		});
	});

	describe('persistence', () => {
		test('persists unrestricted positions without their unused annotation selection', () => {
			const { runtime } = createFixture();
			const field = runtime.definition.getField('explore.ngram.tokens')!;
			runtime.state.state.value[field.id] = [
				{ fieldId: 'lemma', fieldState: { exact: true, lemma: '' } },
				{ fieldId: 'word', fieldState: { value: 'boot', caseSensitive: false } },
			];
			const result = runtime.compile('explore.ngram');
			expect(result.encoded['f.ngram-tokens']).toBe('*,word=boot');
			runtime.state.state.value[field.id] = restoreFieldState(field, '*,word=boot', runtime.definition.context);
			expect(runtime.compile('explore.ngram').params).toEqual(result.params);
		});
		test('round-trips indexed child-controller state through its one scoped field value', () => {
			const { runtime } = createFixture();
			runtime.state.state.value['explore.ngram.tokens'] = [
				{ fieldId: 'word', fieldState: { value: 'a,b;c=d', caseSensitive: false } },
				{ fieldId: 'lemma', fieldState: { exact: false, lemma: 'lopen' } },
			] satisfies TokenSequenceFieldState;
			const encoded = runtime.compile('explore.ngram').encoded['f.ngram-tokens'];

			const restored = restoreFieldState(runtime.definition.getField('explore.ngram.tokens')!, encoded!, runtime.definition.context);
			expect(restored).toEqual([
				{ fieldId: 'word', fieldState: { value: 'a,b;c=d', caseSensitive: false } },
				{ fieldId: 'lemma', fieldState: { exact: false, lemma: 'lopen' } },
			]);
		});

		test('restoration rejects token counts below the configured minimum', () => {
			const { runtime, sequence } = createFixture({ size: 'large' }, 2);
			expect(() => restoreFieldState(sequence, 'word=', runtime.definition.context)).toThrow('Cannot restore token sequence length 1; expected 2-5.');
		});

		test('restoration rejects token counts above the configured maximum', () => {
			const { runtime, sequence } = createFixture();
			expect(() => restoreFieldState(sequence, Array.from({ length: 9 }, () => 'word=').join(','), runtime.definition.context)).toThrow('Cannot restore token sequence length 9; expected 1-5.');
		});

		test('restoration rejects unavailable child field ids', () => {
			const { runtime, sequence } = createFixture();
			expect(() => restoreFieldState(sequence, 'removed=', runtime.definition.context)).toThrow("Cannot restore token 1 field 'removed' because it is not available.");
		});

		test('restoration reports nested child codec failures', () => {
			const { runtime, sequence } = createFixture();
			expect(() => restoreFieldState(sequence, 'word=invalid', runtime.definition.context)).toThrow('nested child error');
		});
	});
});
