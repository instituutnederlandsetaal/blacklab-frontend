import { shallowReadonly, shallowRef, type Ref } from 'vue';

import type { CompiledFormResult, FormOverrides, FormRuntime } from '@/features/form';
import { restoreForm } from '@/features/form/model/persistence/restore';
import type { BLCollocationType } from '@/types/blacklabtypes';

import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';

type SharedQuery = {
	patt?: string;
	filter?: string;
	searchfield?: string;
	withspans?: boolean;
	pattgapdata?: string;
};

type SubmittedCollocations = SharedQuery & {
	colltype: BLCollocationType;
	collpatt?: string;
	context?: number | string | null;
	within?: string;
	reltype?: string;
	group?: string;
};

export type SubmittedQuery = (SharedQuery & { colltype?: never }) | SubmittedCollocations;

export type SubmittedSearch = {
	readonly params: Readonly<SubmittedQuery>;
	readonly form: Readonly<Record<string, string | null | readonly (string | null)[]>>;
};

export type SubmittedSearchState = {
	current: Readonly<Ref<SubmittedSearch | undefined>>;
	replace(snapshot: SubmittedSearch): void;
	reset(): void;
};

export function createSubmittedSearch(): SubmittedSearchState {
	const current = shallowRef<SubmittedSearch>();
	return {
		current: shallowReadonly(current),
		replace(snapshot: SubmittedSearch) {
			const form = { ...snapshot.form };
			for (const [key, value] of Object.entries(form)) {
				if (Array.isArray(value)) form[key] = Object.freeze([...value]);
			}
			current.value = Object.freeze({ ...snapshot, params: Object.freeze({ ...snapshot.params }), form: Object.freeze(form) });
		},
		reset() {
			current.value = undefined;
		},
	};
}

/** Restore the editable form from the submitted snapshot. Result controls stay in their stores. */
export function restoreSubmittedForm(runtime: FormRuntime, submitted: SubmittedSearch) {
	const { withspans, pattgapdata: _gap, ...params } = submitted.params;
	const overrides: FormOverrides = params;
	if (withspans) overrides.withspans = true;
	const hit = overrides.group && parseHitGrouping(overrides.group);
	if (hit) overrides.group = serializeHitGrouping(hit.annotation, hit.sensitive);
	if (runtime.definition.context.corpus.isParallelCorpus === false) delete overrides.searchfield;
	return restoreForm(runtime.definition, submitted.form, overrides);
}

/** Collocation grouping defines the query. Ordinary grouping only presets the selected view. */
export function submittedSearchFromResult(result: CompiledFormResult): SubmittedSearch {
	const { sort: _sort, scorertype: _scorer, ...params } = result.params;
	if (params.colltype) return { params, form: result.encoded };
	const { group: _group, ...query } = params;
	return { params: query, form: result.encoded };
}
