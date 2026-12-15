import type { NewFormState } from '@/features/form/model/form-state';
import { encodeFormQuery } from '@/features/form/model/persistence/query';
import { resolvePersistenceSchema } from '@/features/form/model/persistence/schema';
import type { AnyFormTarget } from '@/features/form/model/targets';
import { applyQueryOverrides } from '@/features/form/model/types/blacklab-params';
import type { FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import type { FormEmission, FormIssue } from '@/features/form/model/types/form-output';
import type { CompiledFormResult, CompiledFormSummary } from '@/features/form/model/types/form-result';
import type { FormBoundaryNode } from '@/features/form/model/types/form-shape';

import { collectFormSummaryValues, collectFormValues, type FormFieldVisitor } from './gather';

function compileTarget(target: AnyFormTarget, emissions: readonly FormEmission[], issues: FormIssue[]) {
	const accepted = emissions.filter(({ name }) => {
		if (target.acceptedFieldOutputs.includes(name)) return true;
		issues.push({ severity: 'warning', message: `The form target does not accept output '${name}'; ignoring it.` });
		return false;
	});
	return target.compile(accepted, issues);
}

export function compileFormNode(node: FormBoundaryNode, state: NewFormState, context: FormRuntimeContext) {
	const { emissions, ...collected } = collectFormValues(node, state, context);
	return {
		...(node.target.defaultResultPreset !== undefined ? { resultPreset: node.target.defaultResultPreset } : {}),
		...collected,
		formId: node.id,
		params: compileTarget(node.target, emissions, collected.issues),
		...(node.target.targetView ? { targetView: node.target.targetView } : {}),
	};
}

/** Compile the live-summary projection without resolving persistence or result-preset channels. */
export function compileFormSummary(node: FormBoundaryNode, state: NewFormState, context: FormRuntimeContext, fieldVisitor?: FormFieldVisitor): CompiledFormSummary {
	const { emissions, issues, summaries } = collectFormSummaryValues(node, state, context, fieldVisitor);
	const params = compileTarget(node.target, emissions, issues);
	return { params: applyQueryOverrides(node.target.overridableParams, params, state.rawOverrides), summaries };
}

export function createFormSubmission(
	node: FormBoundaryNode,
	state: NewFormState,
	context: FormRuntimeContext,
	compiled = compileFormNode(node, state, context),
	schema = resolvePersistenceSchema(node, context),
): CompiledFormResult {
	const { tabs, ...result } = compiled;
	result.params = applyQueryOverrides(node.target.overridableParams, result.params, state.rawOverrides);
	return { ...result, encoded: encodeFormQuery(result, tabs, state.state, context, schema) };
}
