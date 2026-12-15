import type { NewFormState } from '@/features/form/model/form-state';
import { encodeFormQuery } from '@/features/form/model/persistence/query';
import { resolvePersistenceSchema } from '@/features/form/model/persistence/schema';
import type { AnyFormTarget } from '@/features/form/model/targets';
import type { FormOverrides, FormParams } from '@/features/form/model/types/blacklab-params';
import type { FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import type { FormEmission, FormIssue, FormOutputName } from '@/features/form/model/types/form-output';
import type { CompiledFormResult, CompiledFormSummary } from '@/features/form/model/types/form-result';
import type { FormBoundaryNode } from '@/features/form/model/types/form-shape';

import { collectFormSummaryValues, collectFormValues, type FormFieldVisitor } from './gather';

function filterTargetEmissions(emissions: readonly FormEmission[], acceptedOutputs: readonly FormOutputName[], issues: FormIssue[]): FormEmission[] {
	return emissions.filter(emission => {
		if (acceptedOutputs.includes(emission.name)) return true;
		issues.push({ severity: 'warning', message: `The form target does not accept output '${emission.name}'; ignoring it.` });
		return false;
	});
}

export function compileFormNode(node: FormBoundaryNode, state: NewFormState, context: FormRuntimeContext) {
	const { emissions, ...collected } = collectFormValues(node, state, context);
	const accepted = filterTargetEmissions(emissions, node.target.acceptedOutputs, collected.issues);
	const params = node.target.compile(accepted, collected.issues);
	return {
		...(node.target.defaultResultPreset !== undefined ? { resultPreset: node.target.defaultResultPreset } : {}),
		...collected,
		formId: node.id,
		params,
		...(node.target.targetView ? { targetView: node.target.targetView } : {}),
	};
}

/** Compile the live-summary projection without resolving persistence or result-preset channels. */
export function compileFormSummary(node: FormBoundaryNode, state: NewFormState, context: FormRuntimeContext, fieldVisitor?: FormFieldVisitor): CompiledFormSummary {
	const collected = collectFormSummaryValues(node, state, context, fieldVisitor);
	const accepted = filterTargetEmissions(collected.emissions, node.target.acceptedOutputs, collected.issues);
	return { params: node.target.compile(accepted, collected.issues), summaries: collected.summaries };
}

/** Only query outputs can replace compiled values. Result presets come from the current form. */
export function applyQueryOverrides(target: AnyFormTarget, compiled: FormParams, overrides: FormOverrides): FormParams {
	const params = { ...compiled };
	for (const key of target.queryOutputs) {
		if (overrides[key] !== undefined) Object.assign(params, { [key]: overrides[key] });
	}
	return params;
}

export function createFormSubmission(
	node: FormBoundaryNode,
	state: NewFormState,
	context: FormRuntimeContext,
	compiled = compileFormNode(node, state, context),
	schema = resolvePersistenceSchema(node, context),
): CompiledFormResult {
	const { tabs, ...result } = compiled;
	result.params = applyQueryOverrides(node.target, result.params, state.rawOverrides);
	for (const output of node.target.requiredOutputs ?? []) {
		if (!(output in result.params)) result.issues.push({ severity: 'error', message: `Required output '${output}' is missing.` });
	}
	return { ...result, encoded: encodeFormQuery(result, tabs, state.state, context, schema) };
}
