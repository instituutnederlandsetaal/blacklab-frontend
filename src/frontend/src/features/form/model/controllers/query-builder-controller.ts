import { toValue } from 'vue';

import { createDefaultCqlQueryBuilderData, isCqlAttributeData, tokenToPatternParts, queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import type { CqlAttributeData, CqlAttributeGroupData, CqlGroupEntry } from '@/features/cql-query-builder/model';
import type { QueryBuilderFieldConfig, QueryBuilderFieldDefinition, QueryBuilderFieldState } from '@/features/form/fields/query-builder-field';
import { defineFieldController, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { compileCql } from '@/shared/blacklab-query/compile';
import { findOption } from '@/shared/options';
import { array, bool, keyed, number, object, PersistenceCodec, scalar } from '@/shared/persistence-codec';

function findUnavailableAnnotation(group: CqlAttributeGroupData, config: QueryBuilderFieldConfig): string | null {
	for (const entry of group.entries) {
		if (isCqlAttributeData(entry)) {
			if (entry.values.some(Boolean) && !findOption(config.options.annotationOptions, entry.annotationId)) return entry.annotationId;
		} else {
			const unavailable = findUnavailableAnnotation(entry, config);
			if (unavailable) return unavailable;
		}
	}
	return null;
}

function validateRepeatBounds(token: QueryBuilderFieldState['tokens'][number]): string | undefined {
	const { minRepeats, maxRepeats } = token.properties;
	if (!Number.isInteger(minRepeats) || minRepeats < 0) return 'Querybuilder repeat minimum must be a non-negative integer.';
	if (maxRepeats === null) return;
	if (!Number.isInteger(maxRepeats) || maxRepeats < 0) return 'Querybuilder repeat maximum must be a non-negative integer.';
	if (minRepeats > maxRepeats) return 'Querybuilder repeat minimum cannot exceed its maximum.';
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
	})
	.refine((state, { config }) => {
		for (const token of state.tokens) {
			const invalidRepeat = validateRepeatBounds(token);
			if (invalidRepeat) return invalidRepeat;
			const unavailable = findUnavailableAnnotation(token.rootAttributeGroup, config);
			if (unavailable) return `Cannot restore querybuilder annotation '${unavailable}' because it is not available in the current form.`;
		}
	});

export const queryBuilderController = defineFieldController<'cql-query-builder', QueryBuilderFieldDefinition>({
	kind: 'cql-query-builder',
	createDefaultState: config => createDefaultCqlQueryBuilderData(config.options.defaultAnnotationId),
	persistence: { key: () => 'query', codec: queryBuilderPersistenceCodec },
	outputs: ['patt'],
	collect(_config, _runtime, state, emit) {
		const pattern = queryBuilderStateToPattern(state);
		if (pattern) emit('patt', pattern);
	},
	summarize(config, runtime, state, emit) {
		const pattern = queryBuilderStateToPattern(state);
		const cql = pattern && compileCql(pattern);
		if (cql) emit({ label: toValue(config.displayName) ?? runtime.translate.$t('search.advanced.queryBuilder'), value: cql });
	},
});
