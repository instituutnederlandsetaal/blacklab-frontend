import type { BLCollocationOptions, BLCollocationQuery, BLCollocationType } from '@/types/blacklabtypes';

import type { FormOutputName } from './form-output';

import { parseCollocationContext } from '@/shared/blacklab-query/collocation-context';
import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

/**
 * A field disabled by a restored parameter cannot be corrected until the override
 * is cleared. Use the same rule for rendering and for blocking submission.
 */
export function isOverridden(outputs: readonly FormOutputName[], overridableParams: readonly (keyof FormOverrides)[] | undefined, overrides: FormOverrides) {
	return overridableParams?.some(param => outputs.includes(param) && overrides[param] !== undefined) ?? false;
}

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
export function queryOverrides(overridableParams: readonly (keyof FormOverrides)[], compiled: CompiledParams, canonical: CompiledParams): FormOverrides {
	const unmatched = overridableParams.filter(key => canonical[key] !== undefined && comparableValue(compiled, key) !== comparableValue(canonical, key));
	return Object.fromEntries(unmatched.map(key => [key, canonical[key]]));
}

/** Restoring query parameters preserves the current form’s result presets. */
export function applyQueryOverrides<P extends CompiledParams>(overridableParams: readonly (keyof FormOverrides)[], compiled: P, overrides: FormOverrides = {}): P {
	const params = { ...compiled };
	for (const key of overridableParams) {
		if (overrides[key] !== undefined) Object.assign(params, { [key]: overrides[key] });
	}
	return params;
}
