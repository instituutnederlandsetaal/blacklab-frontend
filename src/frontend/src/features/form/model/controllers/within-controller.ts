import type { WithinFieldDefinition, WithinFieldState } from '@/features/form/fields/within-field';
import { defineFieldController, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { textPredicate, within } from '@/shared/blacklab-query/nodes';
import { findOption, optionLabel } from '@/shared/options';
import { array, keyed, scalar } from '@/shared/persistence-codec';

const attributeCodec = keyed(scalar());
const persistenceCodec = array(scalar<FieldPersistenceContext<WithinFieldDefinition['nodeProps']>>(), ';')
	.default([])
	.transform<WithinFieldState>({
		encode({ element, attributes }, context) {
			if (!element) return [];
			return [
				element,
				...Object.entries(attributes)
					.filter(([, value]) => value.trim())
					.map(([key, value]) => attributeCodec.encode({ key, value }, context)!),
			];
		},
		decode([element, ...entries], context) {
			const attributes = new Map<string, string>();
			for (const entry of entries) {
				const { key, value } = attributeCodec.decode(entry, context);
				if (attributes.has(key)) throw new Error('Duplicate within attribute.');
				attributes.set(key, value);
			}
			return { element: element || null, attributes: Object.fromEntries(attributes) };
		},
	})
	.refine((state, { config }) => {
		const option = state.element == null ? null : config.options.find(candidate => candidate.value === state.element);
		if (state.element != null && !option) return `Cannot restore within element '${state.element}' because it is not available in the current form.`;
		const availableAttributes = option?.attributes ?? [];
		const unavailableAttribute = Object.keys(state.attributes).find(attribute => !findOption(availableAttributes, attribute));
		if (unavailableAttribute) return `Cannot restore within attribute '${unavailableAttribute}' because it is not available for element '${state.element ?? ''}'.`;
	});

export const withinController = defineFieldController<'within', WithinFieldDefinition>({
	kind: 'within',
	createDefaultState: () => ({ element: null, attributes: {} }),
	persistence: { key: () => 'within', codec: persistenceCodec },
	outputs: ['patt', 'withspans'],
	collect(_config, _runtime, state, emit) {
		if (!state.element) return;
		const attributes = Object.fromEntries(
			Object.entries(state.attributes)
				.filter(([, value]) => value.trim())
				.map(([name, value]) => [name, textPredicate('wildcard', value)]),
		);
		emit('patt', within(state.element, attributes));
		if (Object.keys(attributes).length) emit('withspans', true);
	},
	summarize(config, runtime, state, emit) {
		if (!state.element) return;
		const selectedOption = findOption(config.options, state.element);
		const option = typeof selectedOption === 'string' ? { value: selectedOption } : (selectedOption ?? { value: state.element });
		emit({ label: runtime.translate.$t(`search.extended.within`), value: optionLabel(option), summaryType: ['patt'] });
	},
});
