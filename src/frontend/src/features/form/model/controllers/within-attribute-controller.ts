import { toValue } from 'vue';

import { createDefaultRangeFieldState, type RangeFieldDefinition, type RangeFieldState } from '@/features/form/fields/generic/range-field';
import { createDefaultSelectFieldState, type SelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import { createDefaultTextFieldState, type TextFieldDefinition, type TextFieldState } from '@/features/form/fields/generic/text-field';
import { summary } from '@/features/form/model/form-summary';
import { createRangePersistenceCodec, selectionPersistenceCodec, plainTextPersistenceCodec } from '@/features/form/model/persistence/shared-field-codecs';
import { defineFieldController } from '@/features/form/model/types/form-controllers';

import { within, withinAttribute, withinAttributeRange } from '@/shared/blacklab-query/nodes';
import { tokenizedStringValues } from '@/shared/utils/string-utils';

/** Configuration shared by controls that constrain an attribute of a CQL within clause. */
export type WithinAttributeControllerConfig = {
	elementName: string;
	attributeName: string;
};

function withinAttributePersistKey(config: WithinAttributeControllerConfig) {
	return `within:${config.elementName}:${config.attributeName}`;
}

export const withinAttributeTextController = defineFieldController<'within-attribute-text', TextFieldDefinition, WithinAttributeControllerConfig>({
	kind: 'within-attribute-text',
	createDefaultState: createDefaultTextFieldState,
	persistence: { key: withinAttributePersistKey, codec: plainTextPersistenceCodec },
	outputs: ['patt', 'withspans'],
	collect(config, _runtime, state: TextFieldState, emit) {
		const value = tokenizedStringValues(state.value, true);
		if (!value.length) return;
		emit('patt', within(config.elementName, withinAttribute(config.attributeName, 'wildcard', value)));
		emit('withspans', true);
	},
	summarize(config, _runtime, state: TextFieldState, emit) {
		const entry = summary(toValue(config.displayName), tokenizedStringValues(state.value, true), ['filter'], config.groupId);
		if (entry) emit(entry);
	},
});

export const withinAttributeSelectController = defineFieldController<'within-attribute-select', SelectFieldDefinition, WithinAttributeControllerConfig>({
	kind: 'within-attribute-select',
	createDefaultState: createDefaultSelectFieldState,
	persistence: { key: withinAttributePersistKey, codec: selectionPersistenceCodec },
	outputs: ['patt', 'withspans'],
	collect(config, _runtime, state, emit) {
		const value = state.filter(value => value.trim());
		if (!value.length) return;
		emit('patt', within(config.elementName, withinAttribute(config.attributeName, 'literal', value)));
		emit('withspans', true);
	},
	summarize(config, _runtime, state, emit) {
		const entry = summary(
			toValue(config.displayName),
			state.filter(value => value.trim()),
			['filter'],
			config.groupId,
			config.options,
		);
		if (entry) emit(entry);
	},
});

export const withinAttributeRangeController = defineFieldController<'within-attribute-range', RangeFieldDefinition, WithinAttributeControllerConfig>({
	kind: 'within-attribute-range',
	createDefaultState: createDefaultRangeFieldState,
	persistence: { key: withinAttributePersistKey, codec: createRangePersistenceCodec(() => false) },
	outputs: ['patt', 'withspans'],
	collect(config, _runtime, state: RangeFieldState, emit) {
		const bounds = { low: state.low.trim(), high: state.high.trim() };
		if (!bounds.low && !bounds.high) return;
		emit('patt', within(config.elementName, withinAttributeRange(config.attributeName, { low: bounds.low || '0', high: bounds.high || '9999' })));
		emit('withspans', true);
	},
	summarize(config, _runtime, state: RangeFieldState, emit) {
		const normalizedState = { ...state, low: state.low.trim(), high: state.high.trim() };
		const entry = summary(toValue(config.displayName), normalizedState, ['filter'], config.groupId);
		if (entry) emit(entry);
	},
});
