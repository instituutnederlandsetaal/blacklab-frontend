import { toValue } from 'vue';

import { createDefaultCqlQueryBuilderData, isCqlAttributeData, tokenToPatternParts, queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import type { CqlAttributeData, CqlAttributeGroupData, CqlGroupEntry } from '@/features/cql-query-builder/model';
import type { QueryBuilderFieldConfig, QueryBuilderFieldDefinition, QueryBuilderFieldState } from '@/features/form/fields/query-builder-field';
import { defineFieldController, FieldError, type FormRuntimeContext, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { compileCql } from '@/shared/blacklab-query/compile';
import { array, bool, keyed, number, object, PersistenceCodec, scalar } from '@/shared/persistence-codec';

function checkAnnotations(group: CqlAttributeGroupData, config: QueryBuilderFieldConfig, runtime: FormRuntimeContext) {
	for (const entry of group.entries) {
		if (!isCqlAttributeData(entry)) checkAnnotations(entry, config, runtime);
		else if (entry.values.some(Boolean)) checkSelection(config.options.annotationOptions, entry.annotationId, runtime);
	}
}

export function collectBuilderPattern(config: QueryBuilderFieldConfig, runtime: FormRuntimeContext, state: QueryBuilderFieldState) {
	for (const [index, token] of state.tokens.entries()) {
		const { minRepeats, maxRepeats } = token.properties;
		if (!Number.isInteger(minRepeats) || minRepeats < 0 || (maxRepeats !== null && (!Number.isInteger(maxRepeats) || maxRepeats < minRepeats))) {
			throw new FieldError(runtime.translate.$t('queryForm.invalidRepeat', { token: index + 1 }));
		}
		checkAnnotations(token.rootAttributeGroup, config, runtime);
	}
	return queryBuilderStateToPattern(state);
}

let nextRestoredId = 0;
/** Allocate unique IDs for nodes reconstructed from persistence payloads. */
function restoredId(prefix: string): string {
	nextRestoredId += 1;
	return `${prefix}_restored_${nextRestoredId}`;
}

const comparatorCodec = scalar().mapped({ '=': 'e', '!=': 'n', startsWith: 's', endsWith: 'd' });
const operatorCodec = scalar().mapped({ '&': 'a', '|': 'o' });

const attributeCodec = keyed(
	object({
		values: array(scalar()).first(),
		comparator: comparatorCodec.default('=').at('c'),
		caseSensitive: bool().default(false).at('s'),
	}),
).transform<CqlAttributeData>({
	encode: ({ annotationId, values, comparator, caseSensitive }) => ({ key: annotationId, value: { values: values.filter(Boolean), comparator, caseSensitive } }),
	decode: ({ key, value }) => ({ id: restoredId('attr'), annotationId: key, ...value }),
});

// Only subgroups need a tag. A literal colon in an annotation id is escaped by keyed().
const entryCodec = new PersistenceCodec<CqlGroupEntry>(
	{
		encode(entry, context) {
			return isCqlAttributeData(entry) ? attributeCodec.encode(entry, context) : 'g:' + groupCodec.encode(entry, context);
		},
		decode(payload, context) {
			return payload?.startsWith('g:') ? groupCodec.decode(payload.slice(2), context) : attributeCodec.decode(payload, context);
		},
	},
	{ structured: true },
);

function activeGroup(group: CqlAttributeGroupData): CqlAttributeGroupData {
	const entries: CqlGroupEntry[] = [];
	for (const entry of group.entries) {
		if (isCqlAttributeData(entry)) {
			if (entry.values.some(Boolean)) entries.push(entry);
		} else {
			const child = activeGroup(entry);
			if (child.entries.length === 1 || child.operator === group.operator) entries.push(...child.entries);
			else if (child.entries.length) entries.push(child);
		}
	}
	if (entries.length === 1 && !isCqlAttributeData(entries[0])) return entries[0];
	return { ...group, operator: entries.length < 2 ? '&' : group.operator, entries };
}

const groupFields = {
	entries: array(entryCodec, '&').first(),
	operator: operatorCodec.default('&').at('r'),
};

const groupCodec: PersistenceCodec<CqlAttributeGroupData> = object(groupFields).transform<CqlAttributeGroupData>({
	encode: group => group,
	decode: group => ({ ...group, id: restoredId('group') }),
});

const repeatCodec = number();
const maxRepeatCodec = new PersistenceCodec<number | null>({
	encode: (value, context) => (value === null ? '*' : repeatCodec.encode(value, context)),
	decode: (payload, context) => (payload === '*' ? null : repeatCodec.decode(payload, context)),
});
const tokenCodec = object({
	...groupFields,
	optional: bool().default(false).at('o'),
	minRepeats: repeatCodec.default(1).at('n'),
	maxRepeats: maxRepeatCodec.default(1).at('x'),
	beginOfSentence: bool().default(false).at('b'),
	endOfSentence: bool().default(false).at('e'),
}).transform<QueryBuilderFieldState['tokens'][number]>({
	encode: ({ properties, rootAttributeGroup }) => ({ ...properties, ...activeGroup(rootAttributeGroup) }),
	decode: ({ operator, entries, ...properties }) => ({ id: restoredId('token'), properties, rootAttributeGroup: { id: restoredId('group'), operator, entries } }),
});

export const queryBuilderPersistenceCodec = array<QueryBuilderFieldState['tokens'][number], FieldPersistenceContext<QueryBuilderFieldConfig>>(tokenCodec)
	.default([])
	.transform<QueryBuilderFieldState>({
		encode: state => state.tokens.filter(token => tokenToPatternParts(token).length),
		decode: (tokens, { config }) => (tokens.length ? { tokens } : createDefaultCqlQueryBuilderData(config.options.defaultAnnotationId)),
	});

export const queryBuilderController = defineFieldController<'cql-query-builder', QueryBuilderFieldDefinition>({
	kind: 'cql-query-builder',
	createDefaultState: config => createDefaultCqlQueryBuilderData(config.options.defaultAnnotationId),
	persistence: { key: () => 'query', codec: queryBuilderPersistenceCodec },
	outputs: ['patt'],
	collect(config, runtime, state, emit) {
		const pattern = collectBuilderPattern(config, runtime, state);
		if (pattern) emit('patt', pattern);
		const cql = pattern && compileCql(pattern);
		if (cql) return { label: toValue(config.displayName) ?? runtime.translate.$t('search.advanced.queryBuilder'), value: cql };
	},
});
