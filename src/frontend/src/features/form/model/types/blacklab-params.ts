import type { BLCollocationOptions, BLCollocationScorer, BLCollocationType } from '@/types/blacklabtypes';

export const DEFAULT_COLLOCATION_WINDOW = 5;
export const SEARCH_STRING_PARAMS = ['patt', 'filter', 'searchfield'] as const;
export const COLLOCATION_STRING_PARAMS = [...SEARCH_STRING_PARAMS, 'collpatt', 'within', 'reltype'] as const;

type SharedFormParams = { patt?: string; filter?: string; searchfield?: string; withspans?: true };

/** Omitted group/sort presets retain result controls; null clears them. */
export type SearchParams = SharedFormParams & { group?: string | null; sort?: string | null; colltype?: never; scorertype?: never };

export type CollocationParams = SharedFormParams &
	BLCollocationOptions & {
		colltype: BLCollocationType;
		group: string;
		sort?: string | null;
	};

export type FormParams = SearchParams | CollocationParams;

/** A null context prevents an invalid window from falling back to the target default. */
type QueryValues = SharedFormParams & {
	colltype?: BLCollocationType;
	collpatt?: string;
	context?: number | string | null;
	within?: string;
	reltype?: string;
};

/** Decoded query values are override candidates until compared with restored widgets. */
export type FormOverrides = QueryValues & { group?: string };

export type CompiledOutputs = QueryValues & {
	group?: string | null;
	sort?: string | null;
	scorertype?: BLCollocationScorer;
};
