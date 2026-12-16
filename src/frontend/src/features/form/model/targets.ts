import { applyQueryOverrides, type CollocationParams, type CompiledParams, type FormOverrides, type FormParams, type SearchParams } from '@/features/form/model/types/blacklab-params';
import { isFormError, type FormEmission, type FormIssue, type FormOutputName, type ResultPreset } from '@/features/form/model/types/form-output';

import { collocationRequest } from '@/shared/blacklab-query/collocation-request';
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
	readonly defaultSearchfield?: string;
	readonly supportedEndpoints: readonly BlackLabEndpointName[];
	/** Report issues with the draft and keep usable parameters for restoration and submission. */
	compile(emissions: readonly FormEmission<FieldOutputs[number]>[], issues: FormIssue[], overrides?: FormOverrides): Params;
};

export type AnyFormTarget = FormTarget<readonly FormOutputName[], FormParams>;

export function compileEmissions<E extends FormEmission>(emissions: readonly E[], issues: FormIssue[], defaultSearchfield?: string): Pick<CompiledParams, E['name'] | 'searchfield'> {
	const params: CompiledParams = {};
	for (const { name, value } of emissions) {
		if (name === 'group' || name === 'sort') {
			params[name] = [params[name], ...(value ?? []).map(item => item.trim())].filter(Boolean).join(',') || null;
			continue;
		}
		if (name === 'withspans') {
			params.withspans = true;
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
	if (defaultSearchfield) params.searchfield ??= defaultSearchfield;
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
		defaultSearchfield: searchfield,
		targetView,
		supportedEndpoints: supportedEndpoints ?? ['hits', 'docs', 'hits-grouped', 'docs-grouped'],
		compile(emissions, issues, overrides) {
			const params = applyQueryOverrides(SEARCH_OVERRIDABLE_PARAMS, compileEmissions(emissions, issues, searchfield), overrides);
			if (targetView === 'hits' && !params.patt?.trim() && !issues.some(isFormError)) issues.push({ severity: 'error', message: 'queryForm.patternRequired' });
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
		compile(emissions, issues, overrides) {
			const compiled = compileEmissions(emissions, issues);
			const { colltype = 'proximity', group, context, within, reltype, ...shared } = applyQueryOverrides(COLLOCATION_OVERRIDABLE_PARAMS, compiled, overrides);
			const params: CollocationParams = { ...shared, colltype, group: group ?? defaultGroup };
			if (colltype !== 'proximity') {
				if (reltype) params.reltype = reltype;
			} else {
				if (reltype) issues.push({ severity: 'error', message: "Output 'reltype' is not valid for proximity collocations; ignoring it." });
				if (within) params.within = within;
				if (context !== undefined) params.context = context;
			}
			const { error } = collocationRequest(params);
			if (error && !issues.some(isFormError)) issues.push({ severity: 'error', message: error });
			return params;
		},
	};
}
