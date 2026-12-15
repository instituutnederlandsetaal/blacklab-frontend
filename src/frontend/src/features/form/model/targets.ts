import {
	COLLOCATION_STRING_PARAMS,
	DEFAULT_COLLOCATION_WINDOW,
	SEARCH_STRING_PARAMS,
	type CollocationParams,
	type CompiledOutputs,
	type FormOverrides,
	type FormParams,
	type SearchParams,
} from '@/features/form/model/types/blacklab-params';
import type { FormEmission, FormIssue, FormOutputName, ResultPreset } from '@/features/form/model/types/form-output';

import { tokenWindow, isTagContext, parseCollocationContext } from '@/shared/blacklab-query/collocation-context';
import { compileCql, compileFilter } from '@/shared/blacklab-query/compile';
import { serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

export type ViewName = 'hits' | 'docs';
type BlackLabEndpointName = 'hits' | 'docs' | 'hits-grouped' | 'docs-grouped' | 'collocations';

export type FormTarget<Accepted extends readonly FormOutputName[], Params extends FormParams = FormParams> = {
	readonly acceptedOutputs: Accepted;
	/** Outputs owned by the query can be overridden when restoring a link. */
	readonly queryOutputs: readonly (Accepted[number] & keyof FormOverrides)[];
	readonly targetView?: ViewName;
	readonly defaultResultPreset?: ResultPreset;
	readonly supportedEndpoints: readonly BlackLabEndpointName[];
	compile(emissions: readonly FormEmission<Accepted[number]>[], issues: FormIssue[], overrides?: Readonly<FormOverrides>): Params;
};

export type AnyFormTarget = FormTarget<readonly FormOutputName[], FormParams>;

const SEARCH_QUERY_OUTPUTS = [...SEARCH_STRING_PARAMS, 'withspans'] as const;
export const SEARCH_OUTPUTS = [...SEARCH_QUERY_OUTPUTS, 'group', 'sort'] as const;
export type SearchOutputName = (typeof SEARCH_OUTPUTS)[number];

export type SearchTargetOptions = {
	targetView?: ViewName;
	supportedEndpoints?: readonly Exclude<BlackLabEndpointName, 'collocations'>[];
	requiredOutputs?: readonly SearchOutputName[];
	defaultSearchfield?: string;
};

function retainFirst<T>(current: T | undefined, candidate: T | null | undefined, output: FormOutputName, issues: FormIssue[]): T | undefined {
	if (candidate == null) return current;
	if (current === undefined) return candidate;
	issues.push({ severity: 'warning', message: `Ignoring repeated non-empty output '${output}'.` });
	return current;
}

function applyStringOverrides(draft: CompiledOutputs, overrides: Readonly<FormOverrides>, keys: readonly (typeof COLLOCATION_STRING_PARAMS)[number][], issues: FormIssue[]): void {
	for (const key of keys) {
		const value = overrides[key];
		if (value === undefined) continue;
		draft[key] = value.trim() || undefined;
		if (!draft[key]) issues.push({ severity: 'warning', message: `Restored override '${key}' is empty after normalization; ignoring it.` });
	}
}

function compileEmissions(emissions: readonly FormEmission[], issues: FormIssue[]): CompiledOutputs {
	const draft: CompiledOutputs = {};
	for (const emission of emissions) {
		switch (emission.name) {
			case 'patt':
			case 'collpatt':
				draft[emission.name] = retainFirst(draft[emission.name], compileCql(emission.value), emission.name, issues);
				break;
			case 'filter':
				draft.filter = retainFirst(draft.filter, compileFilter(emission.value), 'filter', issues);
				break;
			case 'searchfield':
			case 'within':
			case 'reltype':
			case 'scorertype':
				draft[emission.name] = retainFirst(draft[emission.name], emission.value.trim() || undefined, emission.name, issues);
				break;
			case 'colltype':
				draft.colltype = retainFirst(draft.colltype, emission.value, 'colltype', issues);
				break;
			case 'context': {
				const context = emission.value;
				if (context === null) draft.context = null;
				else if (draft.context !== null) draft.context = retainFirst(draft.context, typeof context === 'number' ? context : tokenWindow(...context), 'context', issues);
				break;
			}
			case 'group':
			case 'sort':
				draft[emission.name] = [draft[emission.name], ...(emission.value?.map(item => item.trim()) ?? [])].filter(Boolean).join(',') || null;
				break;
			case 'withspans':
				draft.withspans = true;
				break;
		}
	}
	return draft;
}

export function createSearchTarget(options: SearchTargetOptions = {}): FormTarget<typeof SEARCH_OUTPUTS, SearchParams> {
	const requiredOutputs = new Set(options.requiredOutputs ?? []);
	const defaultSearchfield = options.defaultSearchfield?.trim() || undefined;
	return {
		acceptedOutputs: SEARCH_OUTPUTS,
		queryOutputs: SEARCH_QUERY_OUTPUTS,
		targetView: options.targetView,
		supportedEndpoints: options.supportedEndpoints ?? ['hits', 'docs', 'hits-grouped', 'docs-grouped'],
		compile(emissions, issues, overrides = {}) {
			const draft = compileEmissions(emissions, issues);

			applyStringOverrides(draft, overrides, SEARCH_STRING_PARAMS, issues);
			draft.withspans = overrides.withspans ?? draft.withspans;
			draft.searchfield ??= defaultSearchfield;
			const params: SearchParams = {
				...(draft.group !== undefined ? { group: draft.group } : {}),
				...(draft.sort !== undefined ? { sort: draft.sort } : {}),
				...(draft.withspans !== undefined ? { withspans: draft.withspans } : {}),
			};
			for (const key of SEARCH_STRING_PARAMS) {
				if (draft[key] !== undefined) params[key] = draft[key];
			}
			for (const output of requiredOutputs) {
				if (output in params) continue;
				issues.push({
					severity: 'error',
					message: `Required output '${output}' is missing.`,
				});
			}
			return params;
		},
	};
}

export const searchTarget = createSearchTarget();
export const hitsSearchTarget = createSearchTarget({ targetView: 'hits', supportedEndpoints: ['hits', 'hits-grouped'], requiredOutputs: ['patt'] });
export const docsSearchTarget = createSearchTarget({ targetView: 'docs', supportedEndpoints: ['docs', 'docs-grouped'] });

const COLLOCATION_QUERY_OUTPUTS = [...COLLOCATION_STRING_PARAMS, 'colltype', 'context', 'group'] as const;
export const COLLOCATION_OUTPUTS = [...COLLOCATION_QUERY_OUTPUTS, 'scorertype', 'sort'] as const;

export function createCollocationTarget(defaultAnnotation: string): FormTarget<typeof COLLOCATION_OUTPUTS, CollocationParams> {
	const defaultGroup = serializeHitGrouping(defaultAnnotation.trim());
	return {
		acceptedOutputs: COLLOCATION_OUTPUTS,
		queryOutputs: COLLOCATION_QUERY_OUTPUTS,
		targetView: 'hits',
		defaultResultPreset: 'table',
		supportedEndpoints: ['collocations'],
		compile(emissions, issues, overrides = {}) {
			const draft = compileEmissions(emissions, issues);

			applyStringOverrides(draft, overrides, COLLOCATION_STRING_PARAMS, issues);
			if (overrides.context !== undefined) draft.context = parseCollocationContext(overrides.context);
			if (draft.context === null) {
				issues.push({
					severity: 'error',
					blocking: true,
					messageKey: overrides.context !== undefined ? 'collocations.invalidContext' : undefined,
					message: overrides.context !== undefined ? "Restored override 'context' must be a token count, before:after pair or tag name." : 'Invalid collocation context window.',
				});
			}

			draft.colltype = overrides.colltype ?? draft.colltype ?? 'proximity';
			if (!draft.patt) issues.push({ severity: 'error', blocking: true, messageKey: 'collocations.keywordRequired', message: "Required output 'patt' is missing." });
			if (draft.colltype === 'proximity') {
				if (draft.context === undefined) draft.context = DEFAULT_COLLOCATION_WINDOW;
				if (draft.within && isTagContext(draft.context))
					issues.push({ severity: 'error', blocking: true, messageKey: 'collocations.conflictingContext', message: 'A tag context cannot be combined with a within element.' });
				if (draft.reltype) {
					issues.push({ severity: 'error', message: "Output 'reltype' is not valid for proximity collocations; ignoring it." });
					draft.reltype = undefined;
				}
			} else {
				issues.push({ severity: 'error', blocking: true, messageKey: 'collocations.unsupportedType', message: `Collocation type '${draft.colltype}' is not supported yet.` });
				if (draft.context != null) issues.push({ severity: 'error', message: "Output 'context' is not valid for relation collocations; ignoring it." });
				if (draft.within) issues.push({ severity: 'error', message: "Output 'within' is not valid for relation collocations; ignoring it." });
				draft.context = undefined;
				draft.within = undefined;
			}

			const params: CollocationParams = { colltype: draft.colltype, group: overrides.group ?? draft.group ?? defaultGroup };
			for (const key of COLLOCATION_STRING_PARAMS) {
				if (draft[key] !== undefined) params[key] = draft[key];
			}
			if (draft.context != null) params.context = draft.context;
			if (draft.scorertype) params.scorertype = draft.scorertype;
			if (draft.sort !== undefined) params.sort = draft.sort;
			return params;
		},
	};
}
