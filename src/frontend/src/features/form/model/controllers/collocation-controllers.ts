import type { CollocationContextState } from '@/features/form/fields/collocation-context-field';
import type { CollocationGroupingDefinition, CollocationGroupingOptions, CollocationGroupingState } from '@/features/form/fields/collocation-grouping-field';
import type { SingleSelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import type { WithinFieldDefinition, WithinFieldState } from '@/features/form/fields/within-field';
import type { FieldDefinition } from '@/features/form/model/field-component-props';
import { defineFieldController, FieldError } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { isContextDistance, isTagContext, tokenWindow } from '@/shared/blacklab-query/collocation-context';
import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';
import { findOption, optionLabel } from '@/shared/options';
import { array, number, scalar } from '@/shared/persistence-codec';

export const collocationContextController = defineFieldController<'collocation-context', FieldDefinition<CollocationContextState>>({
	kind: 'collocation-context',
	createDefaultState: () => ({ before: 5, after: 5 }),
	persistence: {
		key: () => 'coll:context',
		encodedValueFromQuery: ({ context, patt }) => {
			// The editor emits no context for 0/0, so only an omitted window maps back to that state.
			if (context === undefined) return patt ? '0' : undefined;
			if (!context || isTagContext(context)) return undefined;
			return String(context);
		},
		codec: array(number(), ':')
			.refine(values => values.length === 1 || values.length === 2)
			.transform<CollocationContextState>({
				encode: ({ before, after }) => (before === after ? [before] : [before, after]),
				decode: ([before, after = before]) => ({ before, after }),
			}),
	},
	outputs: ['context'],
	collect(_config, runtime, { before, after }, emit) {
		if (!isContextDistance(before) || !isContextDistance(after)) throw new FieldError(runtime.translate.$t('queryForm.invalidDistance'));
		if (!before && !after) return;
		emit('context', tokenWindow(before, after));
		return { label: runtime.translate.$t('collocations.context'), value: `L${before}/R${after}` };
	},
});

export const collocationWithinController = defineFieldController<'collocation-within', WithinFieldDefinition, { defaultElement: string | null }>({
	kind: 'collocation-within',
	createDefaultState: config => ({ element: config.defaultElement, attributes: {} }),
	persistence: {
		key: () => 'coll:within',
		// An omitted boundary in a submitted search means document scope, even on a corpus that defaults to sentences.
		encodedValueFromQuery: ({ within, patt }) => within ?? (patt ? '' : undefined),
		codec: scalar().transform<WithinFieldState>({
			encode: state => state.element ?? '',
			decode: element => ({ element: element || null, attributes: {} }),
		}),
	},
	outputs: ['within'],
	collect(config, runtime, { element }, emit) {
		if (!element) return;
		checkSelection(config.options, element, runtime);
		emit('within', element);
		return { label: runtime.translate.$t('collocations.within'), value: element };
	},
});

function defaultGrouping({ defaultAnnotation }: CollocationGroupingOptions) {
	return { annotation: defaultAnnotation, sensitive: false };
}

export const collocationGroupingController = defineFieldController<'collocation-grouping', CollocationGroupingDefinition>({
	kind: 'collocation-grouping',
	createDefaultState: defaultGrouping,
	persistence: {
		key: () => 'coll:group',
		encodedValueFromQuery: ({ group }, config) => {
			if (!group) return;
			const parsed = parseHitGrouping(group);
			if (parsed && parsed.fieldName === undefined && findOption(config.options, parsed.annotation)) return group;
		},
		codec: scalar().transform<CollocationGroupingState>({
			encode: ({ annotation, sensitive }) => serializeHitGrouping(annotation, sensitive),
			decode(value) {
				const group = parseHitGrouping(value);
				if (!group || group.fieldName !== undefined) throw new Error('Expected a single hit annotation.');
				return { annotation: group.annotation, sensitive: group.sensitive };
			},
		}),
	},
	outputs: ['group'],
	collect(config, runtime, { annotation, sensitive }, emit) {
		checkSelection(config.options, annotation, runtime);
		emit('group', [serializeHitGrouping(annotation, sensitive)]);
		const label = optionLabel(findOption(config.options, annotation) ?? annotation);
		return { label: runtime.translate.$t('collocations.annotation'), value: sensitive ? `${label} (${runtime.translate.$t('collocations.sensitive')})` : label };
	},
});

export const collocationScorerController = defineFieldController<'collocation-scorer', SingleSelectFieldDefinition, { defaultValue: string }>({
	kind: 'collocation-scorer',
	createDefaultState: config => config.defaultValue,
	persistence: {
		key: () => 'coll:scorer',
		encodedValueFromQuery: ({ scorertype }, config) => (scorertype && findOption(config.options, scorertype) ? scorertype : undefined),
		codec: scalar(),
	},
	outputs: ['scorertype'],
	collect(config, runtime, scorer, emit) {
		checkSelection(config.options, scorer, runtime);
		emit('scorertype', scorer);
	},
});
