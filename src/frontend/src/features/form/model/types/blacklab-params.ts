import type { BLCollocationScorer, BLCollocationType } from '@/types/blacklabtypes';

export const SEARCH_STRING_PARAMS = ['patt', 'filter', 'searchfield'] as const;
export const COLLOCATION_STRING_PARAMS = ['patt', 'collpatt', 'filter', 'searchfield', 'within', 'reltype', 'annotation'] as const;

type SharedFormParams = { patt?: string; filter?: string; searchfield?: string; withspans?: true };

/** Omitted group/sort presets retain result controls; null clears them. */
export type SearchParams = SharedFormParams & { group?: string | null; sort?: string | null; colltype?: never; scorertype?: never };

export type CollocationParams = SharedFormParams & {
	colltype: BLCollocationType;
	collpatt?: string;
	context?: number | string;
	within?: string;
	reltype?: string;
	annotation: string;
	sensitive: boolean;
	sort?: string | null;
	group?: never;
	scorertype?: BLCollocationScorer;
};

export type FormParams = SearchParams | CollocationParams;

/** Decoded form-owned request values are override candidates until compared with restored widgets.
 * A null context records an invalid URL value, so compilation cannot silently use its default. */
export type FormOverrides = Partial<Omit<CollocationParams, 'context' | 'group' | 'sort' | 'scorertype'>> & {
	context?: CollocationParams['context'] | null;
};
