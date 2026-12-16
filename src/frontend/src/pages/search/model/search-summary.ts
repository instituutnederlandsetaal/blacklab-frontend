import { computed, toValue, type MaybeRefOrGetter, type Ref } from 'vue';

import type { FormOverrides, RestoredForm, SummaryEntry } from '@/features/form';
import type { SubmittedSearch } from '@/pages/search/model/submitted-search';

export type SearchSummary = { pattern?: string; filter?: string };

export function summarizeForm(entries: readonly SummaryEntry[], collocations: boolean, overrides: FormOverrides = {}) {
	function format(types: (keyof FormOverrides)[], separator = ', ') {
		const parts = types.flatMap(type => {
			const summaries = entries.filter(entry => entry.summaryType.includes(type));
			const raw = overrides[type];
			if (raw !== undefined) return [`${summaries[0]?.label ?? type}: ${raw}`];
			return summaries.map(entry => `${entry.label}: ${entry.value}`);
		});
		return parts.join(separator) || undefined;
	}
	return {
		pattern: collocations ? format(['patt', 'collpatt', 'context', 'within', 'group', 'reltype'], ' · ') : (overrides.patt ?? format(['patt'])),
		filter: overrides.filter ?? format(['filter']),
	};
}

/** Summarize the submitted query; editable drafts and result controls are not inputs. */
export function createSearchSummary(submittedInput: MaybeRefOrGetter<SubmittedSearch | undefined>, restored: Readonly<Ref<RestoredForm | null>>) {
	return computed<SearchSummary>(() => {
		const params = toValue(submittedInput)?.params;
		const form = restored.value;
		const summary = form?.summaries && summarizeForm(form.summaries, !!params?.colltype, form.state.rawOverrides);
		return { pattern: summary?.pattern || params?.patt || undefined, filter: summary?.filter || params?.filter || undefined };
	});
}
