import { computed, toValue, type MaybeRefOrGetter, type Ref } from 'vue';

import type { CompiledFormResult, FormOverrides, RestoredForm, SummaryEntry, SummaryType } from '@/features/form';
import type { SubmittedSearch } from '@/pages/search/model/submitted-search';

export type SearchSummary = { pattern?: string; filter?: string };

const collocationSummaryTypes = ['patt', 'collpatt', 'context', 'within', 'group', 'reltype'] as const;

export function summarizeCompiledForm(result: CompiledFormResult, overrides: FormOverrides = {}) {
	const pattern = result.params.colltype
		? result.summaries
				.flatMap(entry => {
					const type = collocationSummaryTypes.find(name => entry.summaryType.includes(name));
					return type ? [`${entry.label}: ${overrides[type] ?? entry.value}`] : [];
				})
				.join(' · ')
		: formatSummaryEntries(result.summaries, 'patt');
	return { pattern: pattern || undefined, filter: formatSummaryEntries(result.summaries, 'filter') };
}

/** Return undefined when no field contributes, so callers can fall back to raw query text. */
function formatSummaryEntries(entries: readonly SummaryEntry[], type: SummaryType): string | undefined {
	const matching = entries.filter(entry => entry.summaryType.includes(type));
	return matching.length ? matching.map(entry => `${entry.label}: ${entry.value}`).join(', ') : undefined;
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
