import * as FilterModule from '@/app/legacy-stores/filter-store';
import { parseGroupBy, unsupportedGrouping, type GroupBy, type SortBy } from '@/pages/search/results/groupby/grouping';
import type { NormalizedAnnotation, NormalizedMetadataField } from '@/types/apptypes';

import { spanFilterId } from '@/shared/blacklab-helpers/span-filters-helper';
import type { Translate } from '@/shared/i18n';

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
				? i18n.$t('results.groupBy.summary.metadata', { field: i18n.$tMetaDisplayName(metadata[meta.field] ?? { id: meta.field }) }).toString()
				: i18n.$t('results.groupBy.specify').toString();
		} else if (g.type === 'group-property') {
			if (g.property === 'identity') return i18n.$t('results.table.sort_groupName').toString();
			else if (g.property === 'size') return i18n.$t('results.table.sort_groupSize').toString();
			else if (g.property === 'score') return i18n.$t('collocations.results.associationShort').toString();
			else {
				// unknown, return as-is
				unsupportedGrouping(g.property);
				// @ts-expect-error g.property is never
				return g.property;
			}
		} else if (g.type === 'custom') {
			// Unknown.
			return g.value;
		} else {
			unsupportedGrouping(g);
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
