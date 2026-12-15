import { computed, toValue, type MaybeRefOrGetter, type Ref } from 'vue';

import type { CompiledFormResult, FormOverrides, RestoredForm } from '@/features/form';
import type { SubmittedSearch } from '@/pages/search/model/submitted-search';

export type SearchSummary = { pattern?: string; filter?: string };

export function summarizeCompiledForm(result: CompiledFormResult, overrides: FormOverrides = {}) {
	function format(types: (keyof FormOverrides)[], separator = ', ') {
		const entries = types.flatMap(type => {
			const summaries = result.summaries.filter(entry => entry.summaryType.includes(type));
			const raw = overrides[type];
			if (raw !== undefined) return [`${summaries[0]?.label ?? type}: ${raw}`];
			return summaries.map(entry => `${entry.label}: ${entry.value}`);
		});
		return entries.join(separator) || undefined;
	}
	return {
		pattern: result.params.colltype ? format(['patt', 'collpatt', 'context', 'within', 'group', 'reltype'], ' · ') : (overrides.patt ?? format(['patt'])),
		filter: overrides.filter ?? format(['filter']),
	};
}

/** Summarize the submitted query; editable drafts and result controls are not inputs. */
export function createSearchSummary(submittedInput: MaybeRefOrGetter<SubmittedSearch | undefined>, restored: Readonly<Ref<RestoredForm | null>>) {
	return computed<SearchSummary>(() => {
		const params = toValue(submittedInput)?.params;
		const compiled = restored.value?.submittedResult;
		const summary = compiled && summarizeCompiledForm(compiled, restored.value?.state.rawOverrides);
		return { pattern: summary?.pattern || params?.patt || undefined, filter: summary?.filter || params?.filter || undefined };
	});
}
