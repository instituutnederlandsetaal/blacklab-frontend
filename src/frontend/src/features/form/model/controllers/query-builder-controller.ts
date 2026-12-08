import { toValue } from 'vue';

import { createDefaultCqlQueryBuilderData, isCqlAttributeData, queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import type { CqlAttributeData, CqlAttributeGroupData, CqlGroupEntry } from '@/features/cql-query-builder/model';
import type { QueryBuilderFieldConfig, QueryBuilderFieldDefinition, QueryBuilderFieldState } from '@/features/form/fields/query-builder-field';
import { compileCql } from '@/features/form/model/compile/query-artifact';
import { array, bool, lazy, number, object, PersistenceCodec, scalar, variant } from '@/features/form/model/controllers/persistence-codec';
import { defineFieldController } from '@/features/form/model/types/form-controllers';

import { findOption } from '@/shared/utils/options';

const CODEC_VERSION = '2';

function findUnavailableAnnotation(group: CqlAttributeGroupData, config: QueryBuilderFieldConfig): string | null {
	for (const entry of group.entries) {
		if (isCqlAttributeData(entry)) {
			if (!findOption(config.options.annotationOptions, entry.annotationId)) return entry.annotationId;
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

const attributeCodec = object({
	annotationId: scalar().at('a'),
	comparator: comparatorCodec.default('=').at('c'),
	values: array(scalar()).default(['']).at('v'),
	caseSensitive: bool().default(false).at('s'),
}).transform<CqlAttributeData>({
	encode: attribute => ({
		annotationId: attribute.annotationId,
		comparator: attribute.comparator,
		values: attribute.values.filter(value => value !== ''),
		caseSensitive: attribute.caseSensitive,
	}),
	decode: attribute => ({ ...attribute, id: restoredId('attr') }),
});

const entryCodec: PersistenceCodec<CqlGroupEntry> = lazy(() =>
	variant<CqlGroupEntry>(
		{
			a: attributeCodec,
			g: groupCodec,
		},
		entry => (isCqlAttributeData(entry) ? 'a' : 'g'),
	),
);

const groupCodec: PersistenceCodec<CqlAttributeGroupData> = object({
	operator: operatorCodec.default('&').at('o'),
	entries: array(entryCodec).default([]).at('e'),
}).transform<CqlAttributeGroupData>({
	encode: group => ({ operator: group.operator, entries: group.entries }),
	decode: group => ({ ...group, id: restoredId('group') }),
});

const repeatCodec = number();
const maxRepeatCodec = new PersistenceCodec<number | null>({
	encode: (value, context) => (value === null ? null : repeatCodec.encode(value, context)),
	decode: (payload, context) => (payload === null ? null : repeatCodec.decode(payload, context)),
});
const tokenCodec = object({
	optional: bool().default(false).at('o'),
	minRepeats: repeatCodec.default(1).at('n'),
	maxRepeats: maxRepeatCodec.at('x'),
	beginOfSentence: bool().default(false).at('b'),
	endOfSentence: bool().default(false).at('e'),
	rootAttributeGroup: groupCodec.at('g'),
}).transform<QueryBuilderFieldState['tokens'][number]>({
	encode: token => ({ ...token.properties, rootAttributeGroup: token.rootAttributeGroup }),
	decode: ({ rootAttributeGroup, ...properties }) => ({ id: restoredId('token'), properties, rootAttributeGroup }),
});

export const queryBuilderPersistenceCodec = object({
	version: scalar()
		.refine(value => (value === CODEC_VERSION ? undefined : `Cannot restore querybuilder value with unsupported version '${value}'.`))
		.at('v'),
	tokens: array(tokenCodec).default([]).at('t'),
})
	.transform<QueryBuilderFieldState>({
		encode: state => ({ version: CODEC_VERSION, tokens: state.tokens }),
		decode: state => ({ tokens: state.tokens }),
	})
	.default(({ config }) => createDefaultCqlQueryBuilderData(config.options.defaultAnnotationId))
	.omitWhen(state => !queryBuilderStateToPattern(state))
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
