import * as FilterModule from '@/app/legacy-stores/filter-store';
import type { NormalizedAnnotation, NormalizedMetadataField } from '@/types/apptypes';
import type { BLSearchResult } from '@/types/blacklabtypes';

import { spanFilterId } from '@/shared/blacklab-helpers/span-filters-helper';
import type { Translate } from '@/shared/i18n';

/** Group by some tokens at a fixed position in the hit. */
export type ContextPositional = {
	type: 'positional';
	/** B === 'before', H === 'from start of hit', A === 'after hit', E === 'from end of hit (reverse)' */
	position: 'B' | 'H' | 'A' | 'E';

	whichTokens: 'specific' | 'first' | 'all';
	/** Unused when whichTokens !== 'specific', but for ease of use we make this always exist. */
	start: number;
	/** Unused when whichTokens !== 'specific', but for ease of use we make this always exist. */
	end: number;
};
/** Group by a labelled part of the hit. E.G. a:[] or _ a:--> _ */
export type ContextLabel = {
	type: 'label';
	label: string;
	relation?: 'source' | 'target' | 'full' | undefined;
};

/** Represents grouping by one or more tokens in the hit */
export type GroupByContext<T extends ContextPositional | ContextLabel = ContextPositional | ContextLabel> = {
	type: 'context';
	fieldName?: string;
	annotation: string | undefined;
	caseSensitive: boolean;

	context: T;
};

/** Document-level metadata */
type MetadataDocument = {
	type: 'document';
	field: string;
};
/** Span-level metadata */
type MetadataSpanAttribute = {
	type: 'span-attribute';
	spanName: string;
	attributeName: string;
};

/** Represents grouping by metadata (document-level or span-level) */
type GroupByMetadata<T extends MetadataDocument | MetadataSpanAttribute = MetadataDocument | MetadataSpanAttribute> = {
	type: 'metadata';
	caseSensitive: boolean;

	metadata: T;
};

type SortByGroupProperty = {
	type: 'group-property';
	property: 'identity' | 'size' | 'score';
};

/**
 * Represents grouping by something we don't support.
 * We just stick the raw string in the value field.
 * Should only occur from deserialization handcrafted urls, or when there are bugs in the parse code.
 */
type GroupByCustom = {
	type: 'custom';
	value: string;
};

type SortingOrGroupingCriterium = GroupByContext | GroupByMetadata | GroupByCustom;
export type GroupBy = SortingOrGroupingCriterium;
export type SortBy = (SortingOrGroupingCriterium | SortByGroupProperty) & { inverted: boolean };
/**
 * We use a helper function to make sure we never forget to handle a type.
 * We always call this with whatever we're switching on after handling all cases, so if we forget one, the argument will suddenly
 * be able to exist and we'll get a compile error.
 */
function never(x: never): never {
	const e = new Error('Unimplemented context info type: ' + JSON.stringify(x, undefined, 2));
	console.error(e, x);
	throw e;
}

function determineRelationPartField(results: BLSearchResult | undefined, label: string, relationPart: string | undefined, fallbackField: string | undefined) {
	const pattern = results?.summary.pattern;
	const matchInfo = pattern?.matchInfos?.[label];
	return (relationPart === 'target' ? matchInfo?.targetField : matchInfo?.fieldName) ?? fallbackField ?? pattern?.fieldName;
}

const positionBySection = { hit: 'H', before: 'B', after: 'A' } as const;
const sectionByPosition = {
	[positionBySection.hit]: 'hit',
	[positionBySection.before]: 'before',
	[positionBySection.after]: 'after',
} as const;

function parsePosition(type: string, spec?: string): ContextPositional | undefined {
	if (type === 'context') {
		// The slider represents one position or one closed interval.
		const match = spec?.match(/^([BHAELR])(?:([1-9]\d*)(?:-([1-9]\d*))?)?$/);
		if (!match) return;
		const [, anchor, first, last] = match;
		const position = (anchor === 'L' ? 'B' : anchor === 'R' ? 'A' : anchor) as ContextPositional['position'];
		const start = Number(first ?? 1);
		const end = last ? Number(last) : start;
		if (start > end || (!first && position === 'E')) return;
		return {
			type: 'positional',
			position,
			whichTokens: first ? 'specific' : 'all',
			start,
			end,
		};
	}

	if (type === 'wordleft' || type === 'wordright') {
		if (spec !== undefined) return;
		return { type: 'positional', position: type === 'wordleft' ? 'B' : 'A', whichTokens: 'first', start: 1, end: 1 };
	}

	const section = type === 'left' ? 'before' : type === 'right' ? 'after' : type;
	if (section !== 'hit' && section !== 'before' && section !== 'after') return;
	const position = positionBySection[section];
	if (spec === undefined) return { type: 'positional', position, whichTokens: 'all', start: 1, end: 1 };
	if (section !== 'hit' && /^[1-9]\d*$/.test(spec)) return { type: 'positional', position, whichTokens: 'specific', start: 1, end: Number(spec) };
}

// The frontend treats case- and diacritics sensitivity together (can't toggle one or the other independently), so preserve BlackLab's mixed modes (ci and di) as custom criteria.
function isSupportedSensitivity(sensitivity: string | undefined) {
	return sensitivity === undefined || sensitivity === 's' || sensitivity === 'i';
}

function parseAnnotation(name: string) {
	const [fieldName, annotation, extra] = name.includes('%') ? name.split('%') : [undefined, name];
	if (!annotation || extra !== undefined) return;
	return { fieldName, annotation };
}

/** Keep the original BlackLab property whenever the editor cannot represent it in full. */
function parseCriterium(criterium: string, results?: BLSearchResult): SortingOrGroupingCriterium {
	const custom: GroupByCustom = { type: 'custom', value: criterium };
	const [type, ...parts] = criterium.split(':');

	switch (type) {
		case 'field': {
			const [field, sensitivity, extra] = parts;
			if (!field || extra !== undefined || !isSupportedSensitivity(sensitivity)) return custom;
			return {
				type: 'metadata',
				metadata: { type: 'document', field },
				caseSensitive: sensitivity === 's',
			};
		}
		case 'span-attribute': {
			const [spanName, attributeName, sensitivity, extra] = parts;
			if (!spanName || !attributeName || extra !== undefined || !isSupportedSensitivity(sensitivity)) return custom;
			return {
				type: 'metadata',
				metadata: { type: 'span-attribute', spanName, attributeName },
				caseSensitive: sensitivity !== 'i',
			};
		}
		case 'capture': {
			const [name, sensitivity, label, relation, extra] = parts;
			if (!name || !label || extra !== undefined || !isSupportedSensitivity(sensitivity)) return custom;
			if (relation !== undefined && relation !== 'source' && relation !== 'target' && relation !== 'full') return custom;

			const parsed = parseAnnotation(name);
			if (!parsed) return custom;
			return {
				type: 'context',
				annotation: parsed.annotation,
				fieldName: determineRelationPartField(results, label, relation, parsed.fieldName),
				caseSensitive: sensitivity === 's',
				context: { type: 'label', label, relation },
			};
		}
		case 'hit':
		case 'left':
		case 'before':
		case 'right':
		case 'after':
		case 'wordleft':
		case 'wordright':
		case 'context': {
			const [name, sensitivity, spec, extra] = parts;
			if (!name || extra !== undefined || !isSupportedSensitivity(sensitivity)) return custom;

			const annotation = parseAnnotation(name);
			const context = parsePosition(type, spec);
			if (!annotation || !context) return custom;
			return { type: 'context', ...annotation, context, caseSensitive: sensitivity !== 'i' };
		}
		default:
			return custom;
	}
}

export function parseSortBy(sortBy: string, results?: BLSearchResult): SortBy {
	const inverted = sortBy.startsWith('-');
	if (inverted) sortBy = sortBy.substring(1);

	if (sortBy === 'identity' || sortBy === 'size' || sortBy === 'score') {
		return {
			type: 'group-property',
			property: sortBy,
			inverted,
		};
	}

	return {
		...parseCriterium(sortBy, results),
		inverted,
	};
}

/**
 * Parse a GroupBy string. It should be pre-separated on comma's.
 * https://blacklab.ivdnt.org/server/rest-api/corpus/hits/get.html#criteria-for-sorting-grouping-and-faceting
 */
export function parseGroupBy(groupBy: string[], results?: BLSearchResult): GroupBy[] {
	return groupBy.map(part => parseCriterium(part, results));
}

function serializeContextProperty(annotation: string | undefined, caseSensitive: boolean, spec: string): string {
	if (spec === 'H' || spec === 'B' || spec === 'A') {
		const property = sectionByPosition[spec];
		return `${property}:${annotation}${caseSensitive ? '' : ':i'}`;
	}
	return `context:${annotation}:${caseSensitive ? 's' : 'i'}:${spec}`;
}

/** See https://blacklab.ivdnt.org/server/rest-api/corpus/hits/get.html#criteria-for-sorting-grouping-and-faceting */
export function serializeSortByOrGroupBy(groupBy: GroupBy | SortBy): string;
export function serializeSortByOrGroupBy(groupBy: GroupBy[] | SortBy[]): string[];
export function serializeSortByOrGroupBy(groupBy: GroupBy | SortBy | GroupBy[] | SortBy[]): string | string[] {
	function serialize(g: GroupBy | SortBy): string {
		switch (g.type) {
			case 'group-property': {
				return g.property;
			}
			case 'metadata': {
				const meta = g.metadata;
				if (meta.type === 'document') {
					return `field:${meta.field}:${g.caseSensitive ? 's' : 'i'}`;
				} else if (meta.type === 'span-attribute') {
					return `span-attribute:${meta.spanName}:${meta.attributeName}:${g.caseSensitive ? 's' : 'i'}`;
				}
				const e = new Error('Unimplemented metadata group type: ' + JSON.stringify(g, undefined, 2));
				console.error(e, g);
				throw e;
			}
			case 'context': {
				const ctx = g.context;
				const sensitivity = g.caseSensitive ? 's' : 'i';
				if (ctx.type === 'label') return `capture:${g.annotation}:${sensitivity}:${ctx.label}${ctx.relation ? ':' + ctx.relation : ''}`;

				const annotation = g.fieldName ? `${g.fieldName}%${g.annotation}` : g.annotation;
				const { position, whichTokens, start, end } = ctx;
				let spec: string = position;
				if (whichTokens === 'first') spec += '1-1';
				if (whichTokens === 'specific') spec += `${start}-${end}`;
				return serializeContextProperty(annotation, g.caseSensitive, spec);
			}
			case 'custom':
				return g.value;
			default:
				never(g);
		}
	}

	return Array.isArray(groupBy) ? groupBy.map(serialize) : serialize(groupBy);
}

export function isValidGroupBy(g: GroupBy): boolean {
	if (!g.type) return false;
	if (g.type === 'metadata') {
		if (g.metadata.type === 'document') return !!g.metadata.field;
		if (g.metadata.type === 'span-attribute') return !!(g.metadata.spanName || g.metadata.attributeName);
	}
	if (g.type === 'context') {
		if (!g.annotation) return false;
		if (g.context.type === 'label' && !g.context.label) return false;
		if (g.context.type === 'positional' && !g.context.position) return false;
		if (g.context.type === 'positional' && g.context.whichTokens === 'specific' && (!g.context.start || !g.context.end)) return false;
	}
	return true;
}

// Take care that groups passed in here don't conform to the corpus
// As we don't validate the groups upfront while decoding the url.
export function humanizeGroupByOrSortBy(i18n: Translate, g: GroupBy | SortBy, annotations: Record<string, NormalizedAnnotation>, metadata: Record<string, NormalizedMetadataField>): string {
	function baseHumanize(g: GroupBy | SortBy): string {
		if (g.type === 'context') {
			if (!g.annotation) return i18n.$t('results.groupBy.specify').toString();
			const field = i18n.$tAnnotDisplayName(g.annotation in annotations ? annotations[g.annotation] : { id: g.annotation, defaultDisplayName: g.annotation });

			if (g.context.type === 'label') return i18n.$t('results.groupBy.summary.labelledWord', { field, label: g.context.label }).toString();

			let positionDisplay: string;
			switch (g.context.position) {
				case 'A':
					positionDisplay = i18n.$t('results.groupBy.summary.position.after').toString();
					break;
				case 'B':
					positionDisplay = i18n.$t('results.groupBy.summary.position.before').toString();
					break;
				case 'H':
					positionDisplay = i18n.$t('results.groupBy.summary.position.hit').toString();
					break;
				case 'E':
					positionDisplay = i18n.$t('results.groupBy.summary.position.end').toString();
					break;
				default:
					positionDisplay = g.context.position;
			}

			switch (g.context.whichTokens) {
				case 'all':
					return i18n.$t('results.groupBy.summary.allWords', { field: field, position: positionDisplay }).toString();
				case 'first':
					return i18n.$t('results.groupBy.summary.firstWord', { field: field, position: positionDisplay }).toString();
				case 'specific':
					return i18n
						.$t('results.groupBy.summary.indexedWord', {
							field: field,
							position: positionDisplay,
							index: g.context.start !== g.context.end ? (g.context.position === 'E' ? `${g.context.end}-${g.context.start}` : `${g.context.start}-${g.context.end}`) : g.context.start,
						})
						.toString();
				default:
					return i18n.$t('results.groupBy.specify').toString();
			}
		} else if (g.type === 'metadata') {
			const meta = g.metadata;
			if (meta.type === 'span-attribute') {
				// Span-level metadata
				let span = meta.spanName;
				const m = span.match(/^with-spans\[([^\]]+)\]$/);
				if (m) {
					// with-spans[verse] -> verse
					span = m[1];
				}
				const filterId = spanFilterId(span, meta.attributeName);
				const filter = FilterModule.getState().filters[filterId];
				return filter ? i18n.$tMetaDisplayName(filter).toString() : i18n.$tSpanAttributeDisplay(span, meta.attributeName).toString();
			}
			// Document-level metadata
			return meta.field
				? i18n.$t('results.groupBy.summary.metadata', { field: i18n.$tMetaDisplayName(metadata[meta.field]) ?? { id: meta.field } }).toString()
				: i18n.$t('results.groupBy.specify').toString();
		} else if (g.type === 'group-property') {
			if (g.property === 'identity') return i18n.$t('results.table.sort_groupName').toString();
			else if (g.property === 'size') return i18n.$t('results.table.sort_groupSize').toString();
			else if (g.property === 'score') return i18n.$t('collocations.results.associationShort').toString();
			else {
				// unknown, return as-is
				never(g.property);
				// @ts-expect-error g.property is never
				return g.property;
			}
		} else if (g.type === 'custom') {
			// Unknown.
			return g.value;
		} else {
			never(g);
			return '';
		}
	}

	const humanized = baseHumanize(g);
	if ('inverted' in g && typeof g.inverted === 'boolean') return humanized + (g.inverted ? ' ↑' : ' ↓');
	return humanized;
}

export function humanizeSerializedGroupBy<T extends string | string[]>(i18n: Translate, g: T, annotations: Record<string, NormalizedAnnotation>, metadata: Record<string, NormalizedMetadataField>): T {
	const r = [g].flat().map(g => humanizeGroupByOrSortBy(i18n, parseGroupBy([g])[0], annotations, metadata));
	// @ts-ignore
	return Array.isArray(g) ? r : r[0];
}
