import type { BLSearchResult } from '@/types/blacklabtypes';

import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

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
export function unsupportedGrouping(x: never): never {
	const e = new Error('Unimplemented context info type: ' + JSON.stringify(x, undefined, 2));
	console.error(e, x);
	throw e;
}

function determineRelationPartField(results: BLSearchResult | undefined, label: string, relationPart: string | undefined, fallbackField: string | undefined) {
	const pattern = results?.summary.pattern;
	const matchInfo = pattern?.matchInfos?.[label];
	return (relationPart === 'target' ? matchInfo?.targetField : matchInfo?.fieldName) ?? fallbackField ?? pattern?.fieldName;
}

const positionBySection = { before: 'B', after: 'A' } as const;
const sectionByPosition = {
	[positionBySection.before]: 'before',
	[positionBySection.after]: 'after',
} as const;

export function groupByHit({
	annotation,
	caseSensitive = false,
	fieldName,
	contextSize = 1,
}: {
	annotation: string;
	caseSensitive?: boolean;
	fieldName?: string;
	contextSize?: number;
}): GroupByContext<ContextPositional> {
	return {
		type: 'context',
		annotation,
		caseSensitive,
		fieldName,
		context: { type: 'positional', position: 'H', whichTokens: 'all', start: 1, end: contextSize },
	};
}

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
	if (section !== 'before' && section !== 'after') return;
	const position = positionBySection[section];
	if (spec === undefined) return { type: 'positional', position, whichTokens: 'all', start: 1, end: 1 };
	if (/^[1-9]\d*$/.test(spec)) return { type: 'positional', position, whichTokens: 'specific', start: 1, end: Number(spec) };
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
		case 'hit': {
			const hit = parseHitGrouping(criterium);
			if (!hit) return custom;
			const annotation = parseAnnotation(hit.annotation);
			return annotation ? groupByHit({ ...annotation, caseSensitive: hit.sensitive }) : custom;
		}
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
				if (spec === 'H' && annotation) return serializeHitGrouping(annotation, g.caseSensitive);
				if (spec === 'B' || spec === 'A') {
					// BlackLab defaults to sensitive matching for before and after properties.
					return `${sectionByPosition[spec]}:${annotation}${g.caseSensitive ? '' : ':i'}`;
				}
				return `context:${annotation}:${sensitivity}:${spec}`;
			}
			case 'custom':
				return g.value;
			default:
				unsupportedGrouping(g);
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
