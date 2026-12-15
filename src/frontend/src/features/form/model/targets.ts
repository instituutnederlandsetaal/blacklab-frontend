import { DEFAULT_COLLOCATION_WINDOW, type CollocationParams, type CompiledOutputs, type FormOverrides, type FormParams, type SearchParams } from '@/features/form/model/types/blacklab-params';
import type { FormEmission, FormIssue, FormOutputName, ResultPreset } from '@/features/form/model/types/form-output';

import { compileCql, compileFilter } from '@/shared/blacklab-query/compile';
import { serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

export type ViewName = 'hits' | 'docs';
type BlackLabEndpointName = 'hits' | 'docs' | 'hits-grouped' | 'docs-grouped' | 'collocations';

export type FormTarget<Accepted extends readonly FormOutputName[], Params extends FormParams = FormParams> = {
	readonly acceptedOutputs: Accepted;
	/** Outputs owned by the query can be overridden when restoring a link. */
	readonly queryOutputs: readonly (Accepted[number] & keyof FormOverrides)[];
	readonly requiredOutputs?: readonly Accepted[number][];
	readonly targetView?: ViewName;
	readonly defaultResultPreset?: ResultPreset;
	readonly supportedEndpoints: readonly BlackLabEndpointName[];
	compile(emissions: readonly FormEmission<Accepted[number]>[], issues: FormIssue[]): Params;
};

export type AnyFormTarget = FormTarget<readonly FormOutputName[], FormParams>;

const SHARED_OUTPUTS = ['patt', 'filter', 'searchfield'] as const;
const SEARCH_QUERY_OUTPUTS = [...SHARED_OUTPUTS, 'withspans'] as const;
export const SEARCH_OUTPUTS = [...SEARCH_QUERY_OUTPUTS, 'group', 'sort'] as const;
export type SearchOutputName = (typeof SEARCH_OUTPUTS)[number];

export type SearchTargetOptions = {
	targetView?: ViewName;
	supportedEndpoints?: readonly Exclude<BlackLabEndpointName, 'collocations'>[];
	requiredOutputs?: readonly SearchOutputName[];
	defaultSearchfield?: string;
};

type Draft = Omit<CompiledOutputs, 'context'> & { context?: number | string | null };

function compileEmissions<E extends FormEmission>(emissions: readonly E[], issues: FormIssue[]): Pick<Draft, E['name']> {
	const params: Draft = {};
	for (const { name, value } of emissions) {
		if (name === 'group' || name === 'sort') {
			params[name] = [params[name], ...(value ?? []).map(item => item.trim())].filter(Boolean).join(',') || null;
			continue;
		}
		if (name === 'withspans') {
			params.withspans = true;
			continue;
		}
		if (name === 'context' && value === null) {
			params.context = null;
			continue;
		}
		let scalar;
		if (name === 'patt' || name === 'collpatt') scalar = compileCql(value);
		else if (name === 'filter') scalar = compileFilter(value);
		else scalar = typeof value === 'string' ? value.trim() : value;
		if (scalar == null || scalar === '') continue;
		if (name in params) issues.push({ severity: 'warning', message: `Ignoring repeated non-empty output '${name}'.` });
		else Object.assign(params, { [name]: scalar });
	}
	return params;
}

export function createSearchTarget(options: SearchTargetOptions = {}): FormTarget<typeof SEARCH_OUTPUTS, SearchParams> {
	const defaultSearchfield = options.defaultSearchfield?.trim() || undefined;
	return {
		acceptedOutputs: SEARCH_OUTPUTS,
		queryOutputs: SEARCH_QUERY_OUTPUTS,
		requiredOutputs: options.requiredOutputs,
		targetView: options.targetView,
		supportedEndpoints: options.supportedEndpoints ?? ['hits', 'docs', 'hits-grouped', 'docs-grouped'],
		compile(emissions, issues) {
			const params = compileEmissions(emissions, issues);
			if (defaultSearchfield) params.searchfield ??= defaultSearchfield;
			return params;
		},
	};
}

export const searchTarget = createSearchTarget();
export const hitsSearchTarget = createSearchTarget({ targetView: 'hits', supportedEndpoints: ['hits', 'hits-grouped'], requiredOutputs: ['patt'] });
export const docsSearchTarget = createSearchTarget({ targetView: 'docs', supportedEndpoints: ['docs', 'docs-grouped'] });

const COLLOCATION_QUERY_OUTPUTS = [...SHARED_OUTPUTS, 'collpatt', 'within', 'reltype', 'colltype', 'context', 'group'] as const;
export const COLLOCATION_OUTPUTS = [...COLLOCATION_QUERY_OUTPUTS, 'scorertype', 'sort'] as const;

export function createCollocationTarget(defaultAnnotation: string): FormTarget<typeof COLLOCATION_OUTPUTS, CollocationParams> {
	const defaultGroup = serializeHitGrouping(defaultAnnotation.trim());
	return {
		acceptedOutputs: COLLOCATION_OUTPUTS,
		queryOutputs: COLLOCATION_QUERY_OUTPUTS,
		targetView: 'hits',
		defaultResultPreset: 'table',
		supportedEndpoints: ['collocations'],
		compile(emissions, issues) {
			const { colltype = 'proximity', group, context = DEFAULT_COLLOCATION_WINDOW, within, reltype, ...shared } = compileEmissions(emissions, issues);
			const params: CollocationParams = { ...shared, colltype, group: group ?? defaultGroup };
			if (colltype !== 'proximity') {
				if (reltype) params.reltype = reltype;
				return params;
			}
			if (reltype) issues.push({ severity: 'error', message: "Output 'reltype' is not valid for proximity collocations; ignoring it." });
			if (within) params.within = within;
			if (context != null) params.context = context;
			else issues.push({ severity: 'error', message: 'Invalid collocation context window.' });
			return params;
		},
	};
}
