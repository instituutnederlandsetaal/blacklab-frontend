import type { CollocateDefinition, CollocateState, CollocationPatternDefinition, CollocationPatternOptions, CollocationPatternState } from '@/features/form/fields/collocation-pattern-field';
import { simplePatternField } from '@/features/form/fields/collocation-pattern-field';
import { collectBuilderPattern, queryBuilderPersistenceCodec } from '@/features/form/model/controllers/query-builder-controller';
import { expertQueryPersistenceCodec, expertQueryToPattern } from '@/features/form/model/controllers/raw-cql-query-controller';
import { annotationValueCodec } from '@/features/form/model/persistence/shared-field-codecs';
import { defineFieldController, encodeFieldState, gatherPattern, restoreFieldState, type FieldPersistenceContext, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';

import { compileCql } from '@/shared/blacklab-query/compile';
import { PersistenceCodec } from '@/shared/persistence-codec';

function collocationPatternToNode(config: CollocationPatternOptions, runtime: FormRuntimeContext, state: CollocationPatternState) {
	if (state.mode === 'expert') return expertQueryToPattern(state.expert);
	if (state.mode === 'advanced') return collectBuilderPattern(config, runtime, state.advanced);
	return gatherPattern(simplePatternField(config, state.simple.annotationId), state.simple.fieldState, runtime);
}

type PatternContext = FieldPersistenceContext<CollocationPatternOptions>;

function defaultPattern({ config, runtime }: PatternContext): CollocationPatternState {
	const annotationId = config.options.defaultAnnotationId;
	const field = simplePatternField(config, annotationId);
	return {
		mode: 'simple',
		simple: { annotationId, fieldState: field.controller.createDefaultState(field, runtime) },
		advanced: queryBuilderPersistenceCodec.decode(null, { config, runtime }),
		expert: '',
	};
}

// Only Expert mode can be reconstructed from CQL alone. Simple and Advanced need their own editor state.
const EXPERT_PREFIX = 'e:';
const ADVANCED_PREFIX = 'a:';

// Only the selected editor contributes to the submitted pattern. The other drafts stay in the live form.
const pattern = new PersistenceCodec<CollocationPatternState, PatternContext>({
	encode(state, context) {
		const { config, runtime } = context;
		if (state.mode === 'expert') {
			const value = expertQueryPersistenceCodec.encode(state.expert, context);
			return value == null ? null : EXPERT_PREFIX + value;
		}
		if (state.mode === 'advanced') {
			const value = queryBuilderPersistenceCodec.encode(state.advanced, context);
			return value == null ? null : ADVANCED_PREFIX + value;
		}
		const { annotationId, fieldState } = state.simple;
		const field = simplePatternField(config, annotationId);
		const value = encodeFieldState(field, fieldState, runtime);
		return value == null ? null : annotationValueCodec.encode({ key: annotationId, value }, context);
	},
	decode(payload, context) {
		const state = defaultPattern(context);
		if (payload == null) return state;
		if (payload.startsWith(EXPERT_PREFIX)) return { ...state, mode: 'expert', expert: expertQueryPersistenceCodec.decode(payload.slice(EXPERT_PREFIX.length), context) };
		if (payload.startsWith(ADVANCED_PREFIX)) return { ...state, mode: 'advanced', advanced: queryBuilderPersistenceCodec.decode(payload.slice(ADVANCED_PREFIX.length), context) };
		const { key: annotationId, value } = annotationValueCodec.decode(payload, context);
		const field = simplePatternField(context.config, annotationId);
		return { ...state, simple: { annotationId, fieldState: restoreFieldState(field, value, context.runtime) } };
	},
});

const collocateCodec = new PersistenceCodec<CollocateState, PatternContext>({
	encode: (state, context) => (state.enabled ? pattern.encode(state.pattern, context) : null),
	decode: (payload, context) => ({ enabled: payload != null, pattern: pattern.decode(payload, context) }),
});

export const keywordController = defineFieldController<'collocation-keyword', CollocationPatternDefinition>({
	kind: 'collocation-keyword',
	createDefaultState: (config, runtime) => pattern.decode(null, { config, runtime }),
	persistence: {
		key: () => 'coll:keyword',
		codec: pattern,
		encodedValueFromQuery: ({ patt }) => patt && EXPERT_PREFIX + patt,
	},
	outputs: ['patt'],
	collect(config, runtime, state, emit) {
		const patt = collocationPatternToNode(config, runtime, state);
		if (patt) emit('patt', patt);
		const value = patt && compileCql(patt);
		if (value) return { label: runtime.translate.$t('collocations.keywordPattern'), value };
	},
});

export const collocateController = defineFieldController<'collocate', CollocateDefinition>({
	kind: 'collocate',
	createDefaultState: (config, runtime) => ({ enabled: false, pattern: pattern.decode(null, { config, runtime }) }),
	persistence: {
		key: () => 'coll:collocate',
		codec: collocateCodec,
		encodedValueFromQuery: ({ collpatt }) => collpatt && EXPERT_PREFIX + collpatt,
	},
	outputs: ['collpatt'],
	collect(config, runtime, state, emit) {
		const patt = state.enabled && collocationPatternToNode(config, runtime, state.pattern);
		if (patt) emit('collpatt', patt);
		const cql = patt && compileCql(patt);
		return {
			label: runtime.translate.$t(cql ? 'collocations.collocatePattern' : 'collocations.collocates'),
			value: cql || runtime.translate.$t('collocations.anyCollocate'),
		};
	},
});
