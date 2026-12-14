import { toValue } from 'vue';

import type { CollocationContextState } from '@/features/form/fields/collocation-context-field';
import type { SingleSelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import type { WithinFieldDefinition, WithinFieldState } from '@/features/form/fields/within-field';
import type { FieldDefinition, NamedFieldDefinition } from '@/features/form/model/field-component-props';
import { defineFieldController, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { findOption, optionLabel } from '@/shared/options';
import { array, bool, number, scalar } from '@/shared/persistence-codec';

function validContext({ before, after }: CollocationContextState) {
	return Number.isSafeInteger(before) && before >= 0 && Number.isSafeInteger(after) && after >= 0 && before + after > 0;
}

export const collocationContextController = defineFieldController<'collocation-context', FieldDefinition<CollocationContextState>>({
	kind: 'collocation-context',
	createDefaultState: () => ({ before: 5, after: 5 }),
	persistence: {
		key: () => 'coll:context',
		codec: array(number(), ':')
			.refine(values => values.length === 1 || values.length === 2)
			.transform<CollocationContextState>({
				encode: ({ before, after }) => (before === after ? [before] : [before, after]),
				decode: ([before, after = before]) => ({ before, after }),
			})
			.default({ before: 5, after: 5 })
			.refine(value => validContext(value) || 'Collocation distances must be non-negative safe integers with at least one token in context.'),
	},
	outputs: ['context'],
	collect(_config, _runtime, state, emit) {
		const { before, after } = state;
		emit('context', validContext(state) ? (before === after ? before : [before, after]) : null);
	},
	summarize(_config, runtime, { before, after }, emit) {
		emit({ label: runtime.translate.$t('collocations.context'), value: `L${before}/R${after}` });
	},
});

export const collocationWithinController = defineFieldController<'collocation-within', WithinFieldDefinition, { defaultElement: string | null }>({
	kind: 'collocation-within',
	createDefaultState: config => ({ element: config.defaultElement, attributes: {} }),
	persistence: {
		key: () => 'coll:within',
		codec: scalar<FieldPersistenceContext<WithinFieldDefinition['nodeProps'] & { defaultElement: string | null }>>()
			.default(({ config }) => config.defaultElement ?? '')
			.transform<WithinFieldState>({
				encode: state => state.element ?? '',
				decode: element => ({ element: element || null, attributes: {} }),
			})
			.refine(({ element }, { config }) => !element || !!findOption(config.options, element) || `Cannot restore collocation boundary '${element}' because it is not available.`),
	},
	outputs: ['within'],
	collect(_config, _runtime, { element }, emit) {
		if (element) emit('within', element);
	},
	summarize(_config, runtime, { element }, emit) {
		if (element) emit({ label: runtime.translate.$t('collocations.within'), value: element });
	},
});

export const collocationAnnotationController = defineFieldController<'collocation-annotation', SingleSelectFieldDefinition, { defaultAnnotation: string }>({
	kind: 'collocation-annotation',
	createDefaultState: config => config.defaultAnnotation,
	persistence: {
		key: () => 'coll:annotation',
		codec: scalar<FieldPersistenceContext<SingleSelectFieldDefinition['nodeProps'] & { defaultAnnotation: string }>>()
			.default(({ config }) => config.defaultAnnotation)
			.refine((value, { config }) => (findOption(config.options, value) ? undefined : `Cannot restore collocation grouping annotation '${value}' because it is not available.`)),
	},
	outputs: ['annotation'],
	collect(_config, _runtime, state, emit) {
		emit('annotation', state);
	},
	summarize(config, _runtime, state, emit) {
		emit({ label: toValue(config.displayName), value: optionLabel(findOption(config.options, state) ?? state) });
	},
});

export const collocationSensitivityController = defineFieldController<'collocation-sensitivity', NamedFieldDefinition<boolean>>({
	kind: 'collocation-sensitivity',
	createDefaultState: () => false,
	persistence: { key: () => 'coll:sensitive', codec: bool().default(false) },
	outputs: ['sensitive'],
	collect(_config, _runtime, state, emit) {
		emit('sensitive', state);
	},
});
