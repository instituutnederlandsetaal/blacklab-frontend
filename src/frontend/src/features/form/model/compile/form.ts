import type { NewFormState } from '@/features/form/model/form-state';
import { formQueryCodec } from '@/features/form/model/persistence/query';
import { resolvePersistenceSchema, type PersistenceSchema } from '@/features/form/model/persistence/schema';
import type { CompiledOutputs, FormOverrides } from '@/features/form/model/types/blacklab-params';
import { encodeFieldState, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';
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

export function compileFormWithOverrides(
	node: FormBoundaryNode,
	state: NewFormState,
	context: FormRuntimeContext,
	overrides: Readonly<FormOverrides>,
	mode: 'submit' | 'restore',
	schema = resolvePersistenceSchema(node, context),
) {
	const { emissions, ...collected } = collectFormValues(node, state, context);
	collected.issues.unshift(...schema.issues);
	const accepted = filterTargetEmissions(emissions, node.target.acceptedOutputs, collected.issues);
	if (mode === 'restore') {
		const baseline: CompiledOutputs = node.target.compile(accepted, []);
		overrides = Object.fromEntries(node.target.queryOutputs.filter(key => overrides[key] !== undefined && overrides[key] !== baseline[key]).map(key => [key, overrides[key]]));
	}
	const params = node.target.compile(accepted, collected.issues, overrides);
	for (const [field, key] of schema.keys) {
		try {
			const value = encodeFieldState(field, state.state[field.id], context);
			if (value != null && value !== field.controller.persistence.fromQuery?.(params)) collected.encoded[formQueryCodec.key(key)] = value;
		} catch (error) {
			collected.issues.push({ severity: 'error', message: `Could not persist '${key}' for controller '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
		}
	}
	const result: CompiledFormResult = {
		...(node.target.defaultResultPreset !== undefined ? { resultPreset: node.target.defaultResultPreset } : {}),
		...collected,
		formId: node.id,
		params,
		...(node.target.targetView ? { targetView: node.target.targetView } : {}),
	};
	return { result, overrides };
}

export function compileFormNode(node: FormBoundaryNode, state: NewFormState, context: FormRuntimeContext, overrides: Readonly<FormOverrides> = {}, schema?: PersistenceSchema): CompiledFormResult {
	return compileFormWithOverrides(node, state, context, overrides, 'submit', schema).result;
}

/** Compile the live-summary projection without resolving persistence or result-preset channels. */
export function compileFormSummary(
	node: FormBoundaryNode,
	state: NewFormState,
	context: FormRuntimeContext,
	overrides: Readonly<FormOverrides> = {},
	fieldVisitor?: FormFieldVisitor,
): CompiledFormSummary {
	const collected = collectFormSummaryValues(node, state, context, fieldVisitor);
	const accepted = filterTargetEmissions(collected.emissions, node.target.acceptedOutputs, collected.issues);
	return { params: node.target.compile(accepted, collected.issues, overrides), summaries: collected.summaries };
}
