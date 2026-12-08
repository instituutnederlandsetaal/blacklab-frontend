import { shallowReadonly, shallowRef, type Ref } from 'vue';

import type { CompiledFormResult, FormOverrides, FormRuntime } from '@/features/form';
import { restoreForm } from '@/features/form/model/persistence/restore';
import type { BLCollocationType } from '@/types/blacklabtypes';

export type SubmittedQuery = {
	patt?: string;
	filter?: string;
	searchfield?: string;
	withspans?: boolean;
	pattgapdata?: string;
	colltype?: BLCollocationType;
	collpatt?: string;
	context?: number | string | null;
	within?: string;
	reltype?: string;
	annotation?: string;
	sensitive?: boolean;
};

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
	if (runtime.definition.context.corpus.isParallelCorpus === false) delete overrides.searchfield;
	return restoreForm(runtime.definition, submitted.form, overrides);
}

/** Grouping, sorting, and scoring belong to result views. */
export function submittedSearchFromResult(result: CompiledFormResult): SubmittedSearch {
	const { group: _group, sort: _sort, scorertype: _scorer, ...params } = result.params;
	return { params, form: result.encoded };
}
