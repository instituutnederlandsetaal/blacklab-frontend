import { DEFAULT_COLLOCATION_WINDOW, type CollocationParams, type CompiledParams, type FormOverrides, type FormParams, type SearchParams } from '@/features/form/model/types/blacklab-params';
import type { FormEmission, FormIssue, FormOutputName, ResultPreset } from '@/features/form/model/types/form-output';

import { compileCql, compileFilter } from '@/shared/blacklab-query/compile';
import { serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

export type ViewName = 'hits' | 'docs';
type BlackLabEndpointName = 'hits' | 'docs' | 'hits-grouped' | 'docs-grouped' | 'collocations';

export type FormTarget<FieldOutputs extends readonly FormOutputName[], Params extends FormParams = FormParams> = {
	readonly acceptedFieldOutputs: FieldOutputs;
	/** A restored link can override these compiled parameters when the fields cannot reproduce them. */
	readonly overridableParams: readonly (FieldOutputs[number] & keyof FormOverrides)[];
	readonly targetView?: ViewName;
	readonly defaultResultPreset?: ResultPreset;
	readonly supportedEndpoints: readonly BlackLabEndpointName[];
	/** Report issues with the draft and keep usable parameters for restoration and submission. */
	compile(emissions: readonly FormEmission<FieldOutputs[number]>[], issues: FormIssue[]): Params;
};

export type AnyFormTarget = FormTarget<readonly FormOutputName[], FormParams>;

type DraftParams = Omit<CompiledParams, 'context'> & { context?: number | string | null };

function compileEmissions<E extends FormEmission>(emissions: readonly E[], issues: FormIssue[]): Pick<DraftParams, E['name']> {
	const params: DraftParams = {};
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

const SHARED_OVERRIDABLE_PARAMS = ['patt', 'filter', 'searchfield'] as const;

const SEARCH_OVERRIDABLE_PARAMS = [...SHARED_OVERRIDABLE_PARAMS, 'withspans'] as const;
export const SEARCH_FIELD_OUTPUTS = [...SEARCH_OVERRIDABLE_PARAMS, 'group', 'sort'] as const;

const COLLOCATION_OVERRIDABLE_PARAMS = [...SHARED_OVERRIDABLE_PARAMS, 'collpatt', 'within', 'reltype', 'colltype', 'context', 'group'] as const;
export const COLLOCATION_FIELD_OUTPUTS = [...COLLOCATION_OVERRIDABLE_PARAMS, 'scorertype', 'sort'] as const;

export type SearchTargetOptions = {
	targetView?: ViewName;
	supportedEndpoints?: readonly Exclude<BlackLabEndpointName, 'collocations'>[];
	defaultSearchfield?: string;
};

export function createSearchTarget({ targetView, supportedEndpoints, defaultSearchfield }: SearchTargetOptions = {}): FormTarget<typeof SEARCH_FIELD_OUTPUTS, SearchParams> {
	const searchfield = defaultSearchfield?.trim();
	return {
		acceptedFieldOutputs: SEARCH_FIELD_OUTPUTS,
		overridableParams: SEARCH_OVERRIDABLE_PARAMS,
		targetView,
		supportedEndpoints: supportedEndpoints ?? ['hits', 'docs', 'hits-grouped', 'docs-grouped'],
		compile(emissions, issues) {
			const params = compileEmissions(emissions, issues);
			if (targetView === 'hits' && !params.patt) issues.push({ severity: 'error', message: 'A hits search requires a pattern.' });
			if (searchfield) params.searchfield ??= searchfield;
			return params;
		},
	};
}

export const searchTarget = createSearchTarget();
export const hitsSearchTarget = createSearchTarget({ targetView: 'hits', supportedEndpoints: ['hits', 'hits-grouped'] });
export const docsSearchTarget = createSearchTarget({ targetView: 'docs', supportedEndpoints: ['docs', 'docs-grouped'] });

export function createCollocationTarget(defaultAnnotation: string): FormTarget<typeof COLLOCATION_FIELD_OUTPUTS, CollocationParams> {
	const defaultGroup = serializeHitGrouping(defaultAnnotation.trim());
	return {
		acceptedFieldOutputs: COLLOCATION_FIELD_OUTPUTS,
		overridableParams: COLLOCATION_OVERRIDABLE_PARAMS,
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
