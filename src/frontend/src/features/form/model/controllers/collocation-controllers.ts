import type { CollocationContextState } from '@/features/form/fields/collocation-context-field';
import type { CollocationGroupingDefinition, CollocationGroupingOptions, CollocationGroupingState } from '@/features/form/fields/collocation-grouping-field';
import type { WithinFieldDefinition, WithinFieldState } from '@/features/form/fields/within-field';
import type { FieldDefinition } from '@/features/form/model/field-component-props';
import { DEFAULT_COLLOCATION_WINDOW } from '@/features/form/model/types/blacklab-params';
import { defineFieldController, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { isTagContext } from '@/shared/blacklab-query/collocation-context';
import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';
import { findOption, optionLabel } from '@/shared/options';
import { array, number, scalar } from '@/shared/persistence-codec';

function defaultWindow() {
	return { before: DEFAULT_COLLOCATION_WINDOW, after: DEFAULT_COLLOCATION_WINDOW };
}

function validContext({ before, after }: CollocationContextState) {
	return Number.isSafeInteger(before) && before >= 0 && Number.isSafeInteger(after) && after >= 0 && before + after > 0;
}

export const collocationContextController = defineFieldController<'collocation-context', FieldDefinition<CollocationContextState>>({
	kind: 'collocation-context',
	createDefaultState: defaultWindow,
	persistence: {
		key: () => 'coll:context',
		fromQuery: ({ context }) => (context && !isTagContext(context) ? String(context) : undefined),
		codec: array(number(), ':')
			.refine(values => values.length === 1 || values.length === 2)
			.transform<CollocationContextState>({
				encode: ({ before, after }) => (before === after ? [before] : [before, after]),
				decode: ([before, after = before]) => ({ before, after }),
			})
			.default(defaultWindow)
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
		// An omitted boundary in a submitted search means document scope, even on a corpus that defaults to sentences.
		fromQuery: ({ within, patt }) => within ?? (patt ? '' : undefined),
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

function defaultGrouping({ defaultAnnotation }: CollocationGroupingOptions) {
	return { annotation: defaultAnnotation, sensitive: false };
}

export const collocationGroupingController = defineFieldController<'collocation-grouping', CollocationGroupingDefinition>({
	kind: 'collocation-grouping',
	createDefaultState: defaultGrouping,
	persistence: {
		key: () => 'coll:group',
		fromQuery: ({ group }) => group ?? undefined,
		codec: scalar<FieldPersistenceContext<CollocationGroupingOptions>>()
			.transform<CollocationGroupingState>({
				encode: ({ annotation, sensitive }) => serializeHitGrouping(annotation, sensitive),
				decode(value, { config }) {
					const group = parseHitGrouping(value);
					// The original property remains a raw override if this editor cannot reproduce it.
					return group && !group.annotation.includes('%') && findOption(config.options, group.annotation) ? group : defaultGrouping(config);
				},
			})
			.default(({ config }) => defaultGrouping(config)),
	},
	outputs: ['group'],
	collect(_config, _runtime, { annotation, sensitive }, emit) {
		emit('group', [serializeHitGrouping(annotation, sensitive)]);
	},
	summarize(config, runtime, { annotation, sensitive }, emit) {
		const label = optionLabel(findOption(config.options, annotation) ?? annotation);
		emit({ label: runtime.translate.$t('collocations.annotation'), value: sensitive ? `${label} (${runtime.translate.$t('collocations.sensitive')})` : label });
	},
});
