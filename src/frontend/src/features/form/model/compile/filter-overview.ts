import { compileEmissions } from '../targets';
import { applyQueryOverrides } from '../types/blacklab-params';
import type { FormOutputName, SummaryEntry } from '../types/form-output';
import type { FormBoundaryNode } from '../types/form-shape';
import type { SummaryTotalsInput } from '../views/summary-view';
import { gather, type QueryState, type ReadFieldValues } from './gather';

/** Only fields contributing to the subcorpus should invalidate the live filter overview. */
export function compileFilterOverview(node: FormBoundaryNode, state: QueryState, readField: ReadFieldValues): { params: SummaryTotalsInput; summaries: SummaryEntry[] } {
	const { target } = node;
	const overrides = target.overridableParams.filter(key => key === 'filter' || key === 'searchfield');
	const relevant = (name: FormOutputName) =>
		(name === 'filter' || name === 'searchfield') && target.acceptedFieldOutputs.includes(name) && !(overrides.includes(name) && state.rawOverrides[name] !== undefined);
	const { emissions, summaries, issues } = gather(node, state, readField, field => field.controller.outputs.some(relevant));
	const compiled = compileEmissions(
		emissions.filter(({ name }) => relevant(name)),
		issues,
		target.defaultSearchfield,
	);
	return {
		params: applyQueryOverrides(overrides, compiled, state.rawOverrides),
		summaries: relevant('filter') ? summaries.filter(entry => entry.summaryType.includes('filter')) : [],
	};
}
