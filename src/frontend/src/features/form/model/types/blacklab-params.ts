import type { BLCollocationOptions, BLCollocationQuery, BLCollocationType } from '@/types/blacklabtypes';

export const DEFAULT_COLLOCATION_WINDOW = 5;

type Query = { patt?: string; filter?: string; searchfield?: string; withspans?: true };
/** Omitted group/sort presets retain result controls; null clears them. */
type Presets = { group?: string | null; sort?: string | null };

export type SearchParams = Query & Presets & { colltype?: never; scorertype?: never };
export type CollocationParams = Query & BLCollocationOptions & { colltype: BLCollocationType; group: string; sort?: string | null };
export type FormParams = SearchParams | CollocationParams;

export type FormOverrides = Query & BLCollocationQuery & { group?: string };
export type CompiledOutputs = Query & Presets & BLCollocationOptions;
