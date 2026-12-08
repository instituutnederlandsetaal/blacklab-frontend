// @vitest-environment jsdom

import { flushPromises, mount } from '@vue/test-utils';
import { expect, test } from 'vitest';

import { createDefaultCqlQueryBuilderData, type CqlQueryBuilderOptions } from '@/features/cql-query-builder/model';

import CqlQueryBuilder from '@/features/cql-query-builder/CqlQueryBuilder.vue';
import QueryBuilderField from '@/features/form/fields/QueryBuilderField.vue';

const options: CqlQueryBuilderOptions = {
	indexId: 'test',
	defaultAnnotationId: 'word',
	textDirection: 'ltr',
	allAnnotationsMap: {},
	autocomplete: async () => [],
	annotationOptions: [],
};

test('adding a token emits an updated query without mutating the supplied value', async () => {
	const modelValue = createDefaultCqlQueryBuilderData('word');
	const wrapper = mount(CqlQueryBuilder, { props: { modelValue, options } });

	await wrapper.get('.bl-token-create').trigger('click');
	await flushPromises();
	const edited = wrapper.emitted('update:modelValue')?.at(-1)?.[0];
	expect(edited).toMatchObject({ tokens: [expect.any(Object), expect.any(Object)] });
	expect(modelValue.tokens).toHaveLength(1);
});

test('clearing repeat inputs converts them to a zero minimum and an unbounded maximum', async () => {
	const modelValue = createDefaultCqlQueryBuilderData('word');
	const attribute = modelValue.tokens[0].rootAttributeGroup.entries[0];
	if (!('values' in attribute)) throw new Error('Expected an attribute');
	attribute.values = ['water'];
	const wrapper = mount(CqlQueryBuilder, { props: { modelValue, options } });
	const minimum = wrapper.get<HTMLInputElement>('input[id$="_repeats_min"]');
	const maximum = wrapper.get<HTMLInputElement>('input[id$="_repeats_max"]');

	await minimum.setValue('');
	await maximum.setValue('');
	await flushPromises();

	expect(minimum.element.value).toBe('0');
	expect(maximum.element.value).toBe('');
	expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toMatchObject({ tokens: [{ properties: { minRepeats: 0, maxRepeats: null, optional: false } }] });
	expect(wrapper.get('.bl-token-cql-preview').text()).toBe('[word="water"]{0,}');
});

test('the form field forwards query-builder values and edits', () => {
	const modelValue = createDefaultCqlQueryBuilderData('word');
	const wrapper = mount(QueryBuilderField, { props: { id: 'query', htmlId: 'query', modelValue, options }, global: { stubs: { CqlQueryBuilder: true } } });
	const builder = wrapper.getComponent(CqlQueryBuilder);
	expect(builder.props()).toMatchObject({ modelValue, options });
	const edited = { tokens: [...modelValue.tokens, ...createDefaultCqlQueryBuilderData('word').tokens] };
	builder.vm.$emit('update:modelValue', edited);
	expect(wrapper.emitted('update:modelValue')).toEqual([[edited]]);
});
