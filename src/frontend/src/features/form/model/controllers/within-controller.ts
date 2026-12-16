import type { WithinFieldDefinition, WithinFieldState } from '@/features/form/fields/within-field';
import { defineFieldController } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { textPredicate, within } from '@/shared/blacklab-query/nodes';
import { optionLabel } from '@/shared/options';
import { array, keyed, scalar } from '@/shared/persistence-codec';

const attributeCodec = keyed(scalar());
const persistenceCodec = array(scalar(), ';')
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
	});

export const withinController = defineFieldController<'within', WithinFieldDefinition>({
	kind: 'within',
	createDefaultState: () => ({ element: null, attributes: {} }),
	persistence: { key: () => 'within', codec: persistenceCodec },
	outputs: ['patt', 'withspans'],
	collect(config, runtime, state, emit) {
		if (!state.element) return;
		checkSelection(config.options, state.element, runtime);
		const option = config.options.find(candidate => candidate.value === state.element);
		checkSelection(option?.attributes ?? [], Object.keys(state.attributes), runtime);
		const attributes = Object.fromEntries(
			Object.entries(state.attributes)
				.filter(([, value]) => value.trim())
				.map(([name, value]) => [name, textPredicate('wildcard', value)]),
		);
		emit('patt', within(state.element, attributes));
		if (Object.keys(attributes).length) emit('withspans', true);
		return { label: runtime.translate.$t('search.extended.within'), value: optionLabel(option ?? state.element), summaryType: ['patt'] };
	},
});
