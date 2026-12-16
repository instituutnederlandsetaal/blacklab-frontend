import { simplePatternField, type CollocationPatternDefinition, type CollocationPatternOptions, type CollocationPatternState } from '@/features/form/fields/collocation-pattern-field';
import { expertQueryPersistenceCodec, expertQueryToPattern } from '@/features/form/model/controllers/raw-cql-query-controller';
import { annotationValueCodec } from '@/features/form/model/persistence/shared-field-codecs';
import { defineFieldController, encodeFieldState, gatherPattern, restoreFieldState, type FieldPersistenceContext, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import type { FormFieldNode } from '@/features/form/model/types/form-shape';

import { combineCqlPatterns, compileCql } from '@/shared/blacklab-query/compile';
import { PersistenceCodec, record, scalar } from '@/shared/persistence-codec';

// An annotation can appear on multiple tabs. Collect it once, in form order.
function extendedFields(config: CollocationPatternOptions, values: Record<string, unknown>) {
	const fields = new Map<string, FormFieldNode>();
	for (const group of config.extendedGroups) {
		for (const field of group.fields) {
			if (Object.hasOwn(values, field.id)) fields.set(field.id, field);
		}
	}
	for (const id of Object.keys(values)) {
		if (!fields.has(id)) throw new Error(`Cannot restore collocation annotation '${id}' because it is not available.`);
	}
	return fields;
}

function collocationPatternToNode(config: CollocationPatternOptions, runtime: FormRuntimeContext, state: CollocationPatternState) {
	if (state.mode === 'expert') return expertQueryToPattern(state.expert);
	if (state.mode === 'extended') {
		const patterns = [];
		for (const [id, field] of extendedFields(config, state.extended)) {
			const node = gatherPattern(field, state.extended[id], runtime);
			if (node) patterns.push(node);
		}
		return combineCqlPatterns(patterns);
	}
	return gatherPattern(simplePatternField(config, state.simple.annotationId), state.simple.fieldState, runtime);
}

type PatternContext = FieldPersistenceContext<CollocationPatternOptions>;

function defaultPattern({ config, runtime }: PatternContext): CollocationPatternState {
	const annotationId = config.defaultAnnotationId;
	const field = simplePatternField(config, annotationId);
	return {
		mode: 'simple',
		simple: { annotationId, fieldState: field.controller.createDefaultState(field, runtime) },
		extended: {},
		expert: '',
	};
}

const EXPERT_PREFIX = 'e:';
const EXTENDED_PREFIX = 'x:';
const extendedCodec = record(scalar()).default({});

// Only the selected editor contributes to the submitted pattern. The other drafts stay in the live form.
const pattern = new PersistenceCodec<CollocationPatternState, PatternContext>({
	encode(state, context) {
		const { config, runtime } = context;
		if (state.mode === 'expert') {
			const value = expertQueryPersistenceCodec.encode(state.expert, context);
			return value == null ? null : EXPERT_PREFIX + value;
		}
		if (state.mode === 'extended') {
			const values: Record<string, string> = {};
			for (const [id, field] of extendedFields(config, state.extended)) {
				const payload = encodeFieldState(field, state.extended[id], runtime);
				if (payload != null) values[id] = payload;
			}
			const value = extendedCodec.encode(values, context);
			return value == null ? null : EXTENDED_PREFIX + value;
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
		if (payload.startsWith(EXTENDED_PREFIX)) {
			const values = extendedCodec.decode(payload.slice(EXTENDED_PREFIX.length), context);
			const fields = extendedFields(context.config, values);
			if (!fields.size) return state;
			for (const [id, field] of fields) state.extended[id] = restoreFieldState(field, values[id], context.runtime);
			return { ...state, mode: 'extended' };
		}
		const { key: annotationId, value } = annotationValueCodec.decode(payload, context);
		const field = simplePatternField(context.config, annotationId);
		return { ...state, simple: { annotationId, fieldState: restoreFieldState(field, value, context.runtime) } };
	},
});

export const keywordController = defineFieldController<'collocation-keyword', CollocationPatternDefinition>({
	kind: 'collocation-keyword',
	createDefaultState: (config, runtime) => defaultPattern({ config, runtime }),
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

export const collocateController = defineFieldController<'collocate', CollocationPatternDefinition>({
	kind: 'collocate',
	createDefaultState: (config, runtime) => defaultPattern({ config, runtime }),
	persistence: {
		key: () => 'coll:collocate',
		codec: pattern,
		encodedValueFromQuery: ({ collpatt }) => collpatt && EXPERT_PREFIX + collpatt,
	},
	outputs: ['collpatt'],
	collect(config, runtime, state, emit) {
		const patt = collocationPatternToNode(config, runtime, state);
		const cql = patt && compileCql(patt);
		if (patt && cql) emit('collpatt', patt);
		return {
			label: runtime.translate.$t(cql ? 'collocations.collocatePattern' : 'collocations.collocates'),
			value: cql || runtime.translate.$t('collocations.anyCollocate'),
		};
	},
});
