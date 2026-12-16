import { shallowReadonly, shallowRef, type Ref } from 'vue';

import type { CompiledParams, FormRuntime } from '@/features/form';
import { restoreForm } from '@/features/form/model/persistence/restore';

/** Direct links can also disable spans explicitly and supply gap values. */
export type SubmittedQuery = Omit<CompiledParams, 'withspans'> & { withspans?: boolean; pattgapdata?: string };

export type SubmittedSearch = {
	readonly params: Readonly<SubmittedQuery>;
	readonly encoded: Readonly<Record<string, string | null | readonly (string | null)[]>>;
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
		replace({ params, encoded }: SubmittedSearch) {
			const fields = { ...encoded };
			for (const [key, value] of Object.entries(fields)) {
				if (Array.isArray(value)) fields[key] = Object.freeze([...value]);
			}
			current.value = Object.freeze({ params: Object.freeze({ ...params }), encoded: Object.freeze(fields) });
		},
		reset() {
			current.value = undefined;
		},
	};
}

/** Restore the editable form from the submitted snapshot. Result controls stay in their stores. */
export function restoreSubmittedForm(runtime: FormRuntime, submitted: SubmittedSearch) {
	const { withspans, pattgapdata: _gap, ...params } = submitted.params;
	const canonical: CompiledParams = params;
	if (withspans) canonical.withspans = true;
	if (runtime.definition.context.corpus.isParallelCorpus === false) delete canonical.searchfield;
	return restoreForm(runtime.definition, submitted.encoded, canonical);
}
