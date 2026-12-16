import type { NewFormState } from '@/features/form/model/form-state';
import { isContainerNode } from '@/features/form/model/form-utils';
import { collectFieldOutputs, FieldError, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import { isFormOutputName, isValidEmission, type Emit, type FormEmission, type FormIssue, type SummaryEntry } from '@/features/form/model/types/form-output';
import type { FormBoundaryNode, FormContainerLikeNode, FormFieldNode, FormNode } from '@/features/form/model/types/form-shape';

import { isOverridden } from '../types/blacklab-params';

import { combineCqlPatterns } from '@/shared/blacklab-query/compile';
import { booleanNode, type CqlPatternNode, type LuceneNode } from '@/shared/blacklab-query/nodes';

type Sink = (emission: FormEmission) => void;
export type GatheredValues = { readonly emissions: readonly FormEmission[]; readonly issues: readonly FormIssue[]; readonly summaries: readonly SummaryEntry[] };
export type ReadFieldValues = (field: FormFieldNode) => GatheredValues;

export function controllerIssue(node: FormNode, error: unknown): FormIssue {
	if (node.kind === 'field' && error instanceof FieldError) return { severity: error.severity, message: error.message, fieldId: node.id };
	return { severity: 'error', message: `Controller for '${node.id}' failed: ${error instanceof Error ? error.message : String(error)}` };
}

function createEmitter(node: FormNode, issues: FormIssue[], sink: Sink): Emit {
	return (name: unknown, value: unknown) => {
		if (value === undefined) return;
		const emission = { name, value };
		if (!isValidEmission(emission)) {
			const knownName = typeof name === 'string' && isFormOutputName(name);
			issues.push({ severity: 'warning', message: `Controller for '${node.id}' emitted ${knownName ? 'malformed' : 'unknown'} output '${String(name)}'; ignoring it.` });
			return;
		}
		if (node.kind === 'field' && !node.controller.outputs.includes(emission.name))
			issues.push({ severity: 'warning', message: `Controller for '${node.id}' emitted undeclared output '${emission.name}'.` });
		sink(emission);
	};
}

export function collectField(field: FormFieldNode, state: unknown, runtime: FormRuntimeContext): GatheredValues {
	const emissions: FormEmission[] = [];
	const issues: FormIssue[] = [];
	const emit = createEmitter(field, issues, emission => emissions.push(emission));
	try {
		const summaries = collectFieldOutputs(field, state, runtime, emit);
		return { emissions, issues, summaries };
	} catch (error) {
		issues.push(controllerIssue(field, error));
		return { emissions: error instanceof FieldError ? [] : emissions, issues, summaries: [] };
	}
}

export type QueryState = Pick<NewFormState, 'uiState' | 'rawOverrides'>;

export function gather(root: FormBoundaryNode, { uiState, rawOverrides }: QueryState, readField: ReadFieldValues, acceptsField?: (field: FormFieldNode) => boolean) {
	const emissions: FormEmission[] = [];
	const issues: FormIssue[] = [];
	const summaries: SummaryEntry[] = [];
	const fields = new Map<FormFieldNode, GatheredValues>();
	const tabs = new Set<string>();

	function visitField(field: FormFieldNode, sink: Sink) {
		if (acceptsField && !acceptsField(field)) return;
		let values = fields.get(field);
		if (!values) {
			values = readField(field);
			fields.set(field, values);
			for (const issue of values.issues) {
				if (issue.fieldId && isOverridden(field.controller.outputs, root.target.overridableParams, rawOverrides)) continue;
				issues.push({ ...issue });
			}
			for (const entry of values.summaries) summaries.push({ ...entry, summaryType: [...entry.summaryType] });
		}
		// Shared fields contribute to each parent's query, with one summary and issue list.
		values.emissions.forEach(sink);
	}

	function visitContainer(node: FormContainerLikeNode, sink: Sink) {
		const patt: CqlPatternNode[] = [];
		const collpatt: CqlPatternNode[] = [];
		const filters: LuceneNode[] = [];
		const scopedSink: Sink = emission => {
			if (emission.name === 'patt') patt.push(emission.value);
			else if (emission.name === 'collpatt') collpatt.push(emission.value);
			else if (emission.name === 'filter') filters.push(emission.value);
			else emissions.push(emission);
		};

		const selectedChild = node.activeChildOutputProducers && node.children.find(child => child.id === uiState[node.id]);
		const activeProducer = selectedChild && node.activeChildOutputProducers?.[selectedChild.id];
		if (activeProducer) tabs.add(`${node.id}:${selectedChild.id}`);

		for (const child of node.children) {
			if (child.kind === 'field') visitField(child, scopedSink);
			else if (isContainerNode(child)) visitContainer(child, scopedSink);
		}
		if (activeProducer) {
			try {
				activeProducer(createEmitter(node, issues, scopedSink));
			} catch (error) {
				issues.push(controllerIssue(node, error));
			}
		}
		const combine = node.kind === 'container' ? node.combine : undefined;
		const pattern = combineCqlPatterns(patt, combine);
		const collocate = combineCqlPatterns(collpatt, combine);
		const filter = booleanNode(combine === 'or' ? 'or' : 'and', filters);
		if (pattern) sink({ name: 'patt', value: pattern });
		if (collocate) sink({ name: 'collpatt', value: collocate });
		if (filter) sink({ name: 'filter', value: filter });
	}

	visitContainer(root, emission => emissions.push(emission));
	return { emissions, issues, summaries, fields, tabs };
}
