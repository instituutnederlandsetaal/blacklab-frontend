import type { BLCollocationOptions, BLCollocationQuery, BLCollocationType } from '@/types/blacklabtypes';

import { parseCollocationContext } from '@/shared/blacklab-query/collocation-context';
import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

export const DEFAULT_COLLOCATION_WINDOW = 5;

type Query = { patt?: string; filter?: string; searchfield?: string; withspans?: true };
/** Omitted group/sort presets retain result controls; null clears them. */
type Presets = { group?: string | null; sort?: string | null };

export type SearchParams = Query & Presets & { colltype?: never; scorertype?: never };
export type CollocationParams = Query & BLCollocationOptions & { colltype: BLCollocationType; group: string; sort?: string | null };
export type FormParams = SearchParams | CollocationParams;

export type FormOverrides = Query & BLCollocationQuery & { group?: string };
export type CompiledParams = Query & Presets & BLCollocationOptions;

function comparableValue(query: CompiledParams, key: keyof FormOverrides) {
	if (key === 'group' && query.group) {
		const hit = parseHitGrouping(query.group);
		if (hit && hit.fieldName === undefined) return serializeHitGrouping(hit.annotation, hit.sensitive);
	}
	if (key === 'context') return parseCollocationContext(query.context) ?? query.context;
	return query[key];
}

/** Compare equivalent spellings without rewriting any value the form cannot reproduce. */
export function queryOverrides(overridableParams: readonly (keyof FormOverrides)[], compiled: CompiledParams, canonical: FormOverrides): FormOverrides {
	const unmatched = overridableParams.filter(key => canonical[key] !== undefined && comparableValue(compiled, key) !== comparableValue(canonical, key));
	return Object.fromEntries(unmatched.map(key => [key, canonical[key]]));
}

/** Restoring query parameters preserves the current form’s result presets. */
export function applyQueryOverrides(overridableParams: readonly (keyof FormOverrides)[], compiled: FormParams, overrides: FormOverrides): FormParams {
	const params = { ...compiled };
	for (const key of overridableParams) {
		if (overrides[key] !== undefined) Object.assign(params, { [key]: overrides[key] });
	}
	return params;
}
